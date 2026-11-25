import type {
  DashRep,
  HeaderMap,
  PlaylistInfo,
  SavedLink,
  Variant,
} from "./types";

const esc = (s: string) => s.replace(/(["\\$`])/g, "\\$1");
const escBat = (s: string) => s.replace(/%/g, "%%").replace(/"/g, '\\"');

/** ffmpeg command that replays the captured headers (bash/zsh syntax). */
export function ffmpegCmd(
  url: string,
  headers: HeaderMap = {},
  name = "output",
): string {
  const parts = ["ffmpeg"];
  if (headers["user-agent"])
    parts.push(`-user_agent "${esc(headers["user-agent"])}"`);
  if (headers.referer) parts.push(`-referer "${esc(headers.referer)}"`);

  const extra: string[] = [];
  if (headers.origin) extra.push(`Origin: ${headers.origin}`);
  if (headers.cookie) extra.push(`Cookie: ${headers.cookie}`);
  if (headers.authorization)
    extra.push(`Authorization: ${headers.authorization}`);
  if (extra.length) {
    const joined =
      extra.map((l) => l.replace(/'/g, "'\\''")).join("\\r\\n") + "\\r\\n";
    parts.push(`-headers $'${joined}'`);
  }

  parts.push(`-i "${url}"`, "-c copy", `"${esc(name)}.mp4"`);
  return parts.join(" ");
}

/** ffmpeg command for Windows .bat scripts (cmd.exe syntax). */
export function ffmpegBatCmd(
  url: string,
  headers: HeaderMap = {},
  name = "output",
): string {
  const parts = ["ffmpeg"];
  if (headers["user-agent"])
    parts.push(`-user_agent "${escBat(headers["user-agent"])}"`);
  if (headers.referer) parts.push(`-referer "${escBat(headers.referer)}"`);

  const extra: string[] = [];
  if (headers.origin) extra.push(`Origin: ${headers.origin}`);
  if (headers.cookie) extra.push(`Cookie: ${headers.cookie}`);
  if (headers.authorization)
    extra.push(`Authorization: ${headers.authorization}`);
  if (extra.length) {
    const joined = extra.map(escBat).join("\\r\\n") + "\\r\\n";
    parts.push(`-headers "${joined}"`);
  }

  parts.push(
    `-i "${url.replace(/%/g, "%%")}"`,
    "-c copy",
    `"${escBat(name)}.mp4"`,
  );
  return parts.join(" ");
}

/** Generates a ready-to-run .sh or .bat script with mkdir per folder and unique safe filenames. */
export function buildBatchScript(
  groups: { folderName: string; links: SavedLink[] }[],
  format: "sh" | "bat",
): string {
  const lines: string[] =
    format === "sh"
      ? ["#!/usr/bin/env bash", "set -euo pipefail", ""]
      : ["@echo off", "chcp 65001 >nul", ""];

  const usedFolders = new Set<string>();

  for (const { folderName, links } of groups) {
    if (!links.length) continue;

    let dir = safeFilename(folderName, "folder");
    if (usedFolders.has(dir)) {
      let n = 2;
      while (usedFolders.has(`${dir} (${n})`)) n++;
      dir = `${dir} (${n})`;
    }
    usedFolders.add(dir);

    lines.push(
      format === "sh"
        ? `mkdir -p "${dir}"`
        : `if not exist "${dir}" mkdir "${dir}"`,
    );

    const usedFiles = new Set<string>();
    for (const [index, link] of links.entries()) {
      const rawName = link.quality
        ? `${link.title} - ${link.quality}`
        : link.title;
      let file = safeFilename(
        `${index + 1}. ${rawName}`,
        `${index + 1}. video`,
      );
      if (usedFiles.has(file)) {
        let n = 2;
        while (usedFiles.has(`${file} (${n})`)) n++;
        file = `${file} (${n})`;
      }
      usedFiles.add(file);

      const outPath = format === "sh" ? `${dir}/${file}` : `${dir}\\${file}`;
      const cmd =
        format === "sh"
          ? ffmpegCmd(link.url, link.headers, outPath)
          : ffmpegBatCmd(link.url, link.headers, outPath);
      lines.push(cmd);
    }

    lines.push("");
  }

  return lines.join(format === "bat" ? "\r\n" : "\n");
}
/** Returns variants if this is a master playlist, otherwise null. */
export function parseMaster(text: string, baseUrl: string): Variant[] | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  if (!lines.some((l) => l.startsWith("#EXT-X-STREAM-INF"))) return null;

  const variants: Variant[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (!line.startsWith("#EXT-X-STREAM-INF:")) continue;

    const attrs = line.slice("#EXT-X-STREAM-INF:".length);
    const bandwidth = /BANDWIDTH=(\d+)/.exec(attrs)?.[1];
    const resolution = /RESOLUTION=(\d+x\d+)/.exec(attrs)?.[1];
    const codecs = /CODECS="([^"]+)"/.exec(attrs)?.[1];

    // The URI is the next non-empty, non-comment line
    let j = i + 1;
    while (j < lines.length && (!lines[j] || lines[j]!.startsWith("#"))) j++;
    const uri = lines[j];
    if (!uri) continue;

    variants.push({
      url: new URL(uri, baseUrl).href,
      bandwidth: bandwidth ? Number(bandwidth) : 0,
      resolution,
      codecs,
    });
  }
  return variants.sort((a, b) => b.bandwidth - a.bandwidth);
}

export function parseDash(
  text: string,
): { reps: DashRep[]; encrypted: boolean } | null {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (
    doc.querySelector("parsererror") ||
    doc.documentElement.localName !== "MPD"
  ) {
    return null;
  }

  const reps: DashRep[] = [];
  for (const set of Array.from(doc.getElementsByTagName("AdaptationSet"))) {
    const setMime =
      set.getAttribute("mimeType") ?? set.getAttribute("contentType") ?? "";

    for (const rep of Array.from(set.getElementsByTagName("Representation"))) {
      const mime = rep.getAttribute("mimeType") ?? setMime;
      const width = rep.getAttribute("width") ?? set.getAttribute("width");
      const height = rep.getAttribute("height") ?? set.getAttribute("height");

      reps.push({
        id: rep.getAttribute("id") ?? "",
        kind:
          /video/.test(mime) || height
            ? "video"
            : /audio/.test(mime)
              ? "audio"
              : "other",
        bandwidth: Number(rep.getAttribute("bandwidth") ?? 0),
        resolution: width && height ? `${width}x${height}` : undefined,
        codecs:
          rep.getAttribute("codecs") ?? set.getAttribute("codecs") ?? undefined,
      });
    }
  }

  return {
    reps: reps.sort((a, b) => b.bandwidth - a.bandwidth),
    encrypted: doc.getElementsByTagName("ContentProtection").length > 0,
  };
}

export async function inspectPlaylist(url: string): Promise<PlaylistInfo> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = (await res.text()).replace(/^\uFEFF/, "").trimStart();

  if (text.startsWith("#EXTM3U")) {
    const variants = parseMaster(text, url);
    return variants ? { type: "master", variants } : { type: "media" };
  }

  if (text.includes("<MPD")) {
    const dash = parseDash(text);
    if (dash) return { type: "dash", ...dash };
  }

  throw new Error("Not a valid playlist");
}

/** Compare playlist URLs ignoring query string and hash (tokens often differ). */
export function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + u.pathname;
  } catch {
    return url;
  }
}

/** Turn a page title into a filename that is safe on every OS and inside shell quotes. */
export function safeFilename(
  title: string | undefined,
  fallback = "output",
): string {
  const cleaned = (title ?? "")
    .replace(/[\u0000-\u001f]/g, "") // control characters
    .replace(/[\\/:*?"<>|!$`]/g, "") // illegal on Windows or special in shells
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "") // no leading/trailing dots
    .slice(0, 120)
    .trim();
  return cleaned || fallback;
}

/** Headers that are safe to keep on disk (no cookies or auth tokens). */
export function storableHeaders(headers: HeaderMap): HeaderMap {
  const out: HeaderMap = {};
  if (headers.referer) out.referer = headers.referer;
  if (headers.origin) out.origin = headers.origin;
  if (headers["user-agent"]) out["user-agent"] = headers["user-agent"];
  return out;
}

const heightOf = (v: Variant) =>
  Number(/x(\d+)$/.exec(v.resolution ?? "")?.[1] ?? 0);

/** Highest-bandwidth 1080p variant (parseMaster already sorts by bandwidth desc). */
export const pick1080 = (variants: Variant[]) =>
  variants.find((v) => heightOf(v) === 1080);

/** Variants if `url` is an HLS master playlist, otherwise null. No DOM needed. */
export async function fetchVariants(url: string): Promise<Variant[] | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const text = (await res.text()).replace(/^\uFEFF/, "").trimStart();
  if (!text.startsWith("#EXTM3U")) return null;
  return parseMaster(text, url);
}
