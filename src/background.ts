import {
  fetchVariants,
  normalizeUrl,
  pick1080,
  safeFilename,
  storableHeaders,
} from "./lib";
import { saveLink, patchLink } from "./savedStore";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  WANTED_HEADERS,
  tabKey,
} from "./types";
import type { HeaderMap, Settings, Stream } from "./types";

const M3U8_URL_RE = /\.(m3u8|mpd)(\?|#|$)/i;
const M3U8_MIME_RE = /(mpegurl|dash\+xml)/i;

// requestId -> captured headers (short-lived, for the Content-Type path)
const pendingHeaders = new Map<string, HeaderMap>();

function pickHeaders(
  requestHeaders: chrome.webRequest.HttpHeader[] = [],
): HeaderMap {
  const out: HeaderMap = {};
  for (const h of requestHeaders) {
    const name = h.name.toLowerCase();
    if (h.value && (WANTED_HEADERS as readonly string[]).includes(name)) {
      out[name as keyof HeaderMap] = h.value;
    }
  }
  return out;
}

// Serialize storage writes: two requests finishing at once would otherwise
// read the same list and one would overwrite the other.
let queue: Promise<void> = Promise.resolve();

const TITLE_FIX_WINDOW_MS = 20_000;
const pendingKey = (tabId: number) => `autosave_${tabId}`;

interface PendingTitle {
  ids: string[];
  until: number;
}

async function trackPendingTitle(tabId: number, id: string) {
  const key = pendingKey(tabId);
  const d = await chrome.storage.session.get(key);
  const prev = d[key] as PendingTitle | undefined;
  const ids = prev && Date.now() < prev.until ? prev.ids : [];
  await chrome.storage.session.set({
    [key]: { ids: [...ids, id], until: Date.now() + TITLE_FIX_WINDOW_MS },
  });
}

async function restoreBadge(tabId: number) {
  const key = tabKey(tabId);
  const d = await chrome.storage.session.get(key);
  const n = ((d[key] as Stream[] | undefined) ?? []).length;
  await chrome.action.setBadgeText({ tabId, text: n ? String(n) : "" });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: "#d93025" });
}

/** Show a short status on the icon, then go back to the stream count. */
async function flashBadge(tabId: number, text: string, color: string) {
  try {
    await chrome.action.setBadgeText({ tabId, text });
    await chrome.action.setBadgeBackgroundColor({ tabId, color });
    await new Promise((r) => setTimeout(r, 2500));
    await restoreBadge(tabId);
  } catch {
    /* tab was closed */
  }
}

async function maybeAutoSave(tabId: number, url: string, headers: HeaderMap) {
  try {
    const d = await chrome.storage.local.get(SETTINGS_KEY);
    const settings: Settings = { ...DEFAULT_SETTINGS, ...d[SETTINGS_KEY] };
    if (!settings.autoSave1080) return;

    const variants = await fetchVariants(url);
    const v = variants && pick1080(variants);
    if (!v) return;

    const tab = await chrome.tabs.get(tabId);
    const link = {
      id: normalizeUrl(v.url),
      url: v.url,
      title: safeFilename(tab.title),
      quality: "1080p FHD",
      pageUrl: tab.url ?? "",
      headers: storableHeaders(headers),
      savedAt: Date.now(),
      auto: true,
    };

    if (await saveLink(link)) {
      await trackPendingTitle(tabId, link.id);
      void flashBadge(tabId, "✓", "#1a7f37");
    }
  } catch (err) {
    console.error("auto-save failed", err);
    void flashBadge(tabId, "!", "#cf222e");
  }
}

function addStream(tabId: number, url: string, headers: HeaderMap = {}): void {
  if (tabId < 0) return; // request not tied to a tab

  queue = queue
    .then(async () => {
      const key = tabKey(tabId);
      const data = await chrome.storage.session.get(key);
      const list: Stream[] = data[key] ?? [];

      const existing = list.find((s) => s.url === url);
      if (existing) {
        // Fill in headers if we only had the URL before
        if (
          !Object.keys(existing.headers).length &&
          Object.keys(headers).length
        ) {
          existing.headers = headers;
          await chrome.storage.session.set({ [key]: list });
        }
        return;
      }

      list.push({ url, headers, time: Date.now() });
      await chrome.storage.session.set({ [key]: list });

      await chrome.action.setBadgeText({ tabId, text: String(list.length) });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#d93025" });

      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#d93025" });
      void maybeAutoSave(tabId, url, headers);
    })
    .catch((err) => console.error("addStream failed", err));
}

// Request headers are only visible here (not in onBeforeRequest)
chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    const headers = pickHeaders(details.requestHeaders);

    if (M3U8_URL_RE.test(details.url)) {
      addStream(details.tabId, details.url, headers);
    } else {
      // Might turn out to be a playlist by Content-Type; keep headers for now
      pendingHeaders.set(details.requestId, headers);
      if (pendingHeaders.size > 500) {
        const oldest = pendingHeaders.keys().next().value;
        if (oldest !== undefined) pendingHeaders.delete(oldest);
      }
    }
  },
  { urls: ["<all_urls>"] },
  ["requestHeaders", "extraHeaders"], // extraHeaders is needed for Cookie/Referer
);

chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    const ct = details.responseHeaders?.find(
      (h) => h.name.toLowerCase() === "content-type",
    );
    if (ct?.value && M3U8_MIME_RE.test(ct.value)) {
      addStream(
        details.tabId,
        details.url,
        pendingHeaders.get(details.requestId),
      );
    }
    pendingHeaders.delete(details.requestId);
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"],
);

chrome.webRequest.onErrorOccurred.addListener(
  (details) => {
    pendingHeaders.delete(details.requestId);
  },
  { urls: ["<all_urls>"] },
);

// Reset the list when the tab navigates to a new page
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading" && changeInfo.url) {
    void chrome.storage.session.remove(tabKey(tabId));
    void chrome.action.setBadgeText({ tabId, text: "" });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void chrome.storage.session.remove(tabKey(tabId));
});

// Correct title/pageUrl of freshly auto-saved links once the tab reports them
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.title === undefined && changeInfo.status !== "complete")
    return;

  void (async () => {
    const key = pendingKey(tabId);
    const d = await chrome.storage.session.get(key);
    const p = d[key] as PendingTitle | undefined;
    if (!p) return;

    if (Date.now() > p.until) {
      await chrome.storage.session.remove(key);
      return;
    }

    const title = safeFilename(tab.title);
    await Promise.all(
      p.ids.map((id) => patchLink(id, { title, pageUrl: tab.url ?? "" })),
    );
  })().catch((err) => console.error("title fix failed", err));
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading" && changeInfo.url) {
    void chrome.storage.session.remove([tabKey(tabId), pendingKey(tabId)]);
    void chrome.action.setBadgeText({ tabId, text: "" });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void chrome.storage.session.remove([tabKey(tabId), pendingKey(tabId)]);
});
