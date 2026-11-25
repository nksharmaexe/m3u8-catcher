import { ffmpegCmd, inspectPlaylist, normalizeUrl } from "./lib";
import { tabKey } from "./types";
import type { PlaylistInfo, Stream } from "./types";

interface Inspected {
  stream: Stream;
  info: PlaylistInfo | null;
  error?: string;
}

const copy = (text: string) => navigator.clipboard.writeText(text);

function button(label: string, onClick: () => Promise<void> | void): HTMLButtonElement {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = async () => {
    await onClick();
    const old = b.textContent;
    b.textContent = "Copied ✓";
    setTimeout(() => (b.textContent = old), 900);
  };
  return b;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderCard(
  { stream, info, error }: Inspected,
  playingKeys: Set<string>,
  container: HTMLElement
): void {
  const { url, headers } = stream;
  const item = el("div", "item");

  let statusText = "couldn't read";
  if (info?.type === "media") statusText = "media playlist";
  if (info?.type === "master") statusText = `master · ${info.variants.length} qualities`;

  item.append(
    el("div", "url", url),
    button("Copy URL", () => copy(url)),
    button("Copy ffmpeg cmd", () => copy(ffmpegCmd(url, headers))),
    el("span", "tag", statusText)
  );

  if (error) item.appendChild(el("div", "err", `Playlist fetch failed: ${error}`));

  if (info?.type === "master") {
    const box = el("div", "variants");
    for (const v of info.variants) {
      const row = el("div", "variant");
      const kbps = Math.round(v.bandwidth / 1000);
      const label = el("span", "label", `${v.resolution ?? "audio/unknown"} · ${kbps} kbps`);

      if (playingKeys.has(normalizeUrl(v.url))) {
        label.appendChild(el("span", "tag playing", "playing"));
      }

      row.append(
        label,
        button("URL", () => copy(v.url)),
        button("ffmpeg", () => copy(ffmpegCmd(v.url, headers)))
      );
      box.appendChild(row);
    }
    item.appendChild(box);
  }

  container.appendChild(item);
}

async function inspectAll(list: Stream[]): Promise<Inspected[]> {
  return Promise.all(
    list.map(async (stream): Promise<Inspected> => {
      try {
        return { stream, info: await inspectPlaylist(stream.url) };
      } catch (err: unknown) {
        return {
          stream,
          info: null,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    })
  );
}

async function render(): Promise<void> {
  const container = document.getElementById("list");
  if (!container) return;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return;

  const key = tabKey(tab.id);
  const data = await chrome.storage.session.get(key);
  const list: Stream[] = data[key] ?? [];

  if (!list.length) {
    container.replaceChildren(
      el("div", "empty", "Nothing yet. Play a video, then reopen this popup.")
    );
    return;
  }

  container.replaceChildren(el("div", "empty", "Checking playlists…"));
  const inspected = await inspectAll(list);

  // Every variant URL that belongs to some detected master
  const variantKeys = new Set<string>();
  for (const r of inspected) {
    if (r.info?.type !== "master") continue;
    for (const v of r.info.variants) variantKeys.add(normalizeUrl(v.url));
  }

  const isVariant = (r: Inspected) => variantKeys.has(normalizeUrl(r.stream.url));
  const visible = inspected.filter((r) => !isVariant(r));
  const hidden = inspected.filter(isVariant);

  // Hidden streams are the ones actually being played: tag them in their master
  const playingKeys = new Set(hidden.map((r) => normalizeUrl(r.stream.url)));

  let showHidden = false;

  const draw = () => {
    container.replaceChildren();
    const shown = showHidden ? inspected : visible;
    shown.forEach((r) => renderCard(r, playingKeys, container));

    if (hidden.length) {
      const footer = el("div", "footer");
      const toggle = document.createElement("button");
      toggle.textContent = showHidden
        ? "Hide variant playlists"
        : `Show ${hidden.length} hidden variant playlist${hidden.length > 1 ? "s" : ""}`;
      toggle.onclick = () => {
        showHidden = !showHidden;
        draw();
      };
      footer.appendChild(toggle);
      container.appendChild(footer);
    }
  };

  draw();
}

void render();