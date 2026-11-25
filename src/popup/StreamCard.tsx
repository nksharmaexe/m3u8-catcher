import { useState } from "react";
import { ffmpegCmd, normalizeUrl, storableHeaders } from "../lib";
import type { Inspected, SavedLink } from "../types";
import { CopyButton } from "./CopyButton";
import { IconExternal, IconTerminal } from "./Icons";
import { MoreMenu } from "./Menu";
import { SaveButton } from "./SaveButton";
import type { SavedApi } from "./useSaved";

interface Props {
  item: Inspected;
  playingKeys: Set<string>;
  baseName: string;
  pageUrl: string;
  saved: SavedApi;
}

const parseResolution = (res?: string) => {
  if (!res) return null;
  const match = /(\d+)x(\d+)/.exec(res);
  if (!match || !match[2]) return { text: res, tag: undefined };
  const h = parseInt(match[2], 10);
  if (h >= 2160) return { text: "4K", tag: "tag-4k" };
  if (h >= 1440) return { text: "1440p", tag: "tag-qhd" };
  if (h >= 1080) return { text: "1080p", tag: "tag-fhd" };
  if (h >= 720) return { text: "720p", tag: "tag-hd" };
  return { text: `${h}p`, tag: "tag-sd" };
};

const formatBitrate = (bw: number) => {
  if (bw >= 1000000) return `${(bw / 1000000).toFixed(1)} Mbps`;
  if (bw > 0) return `${Math.round(bw / 1000)} kbps`;
  return "";
};

const getDomain = (rawUrl: string) => {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return "";
  }
};

export function StreamCard({
  item,
  playingKeys,
  baseName,
  pageUrl,
  saved,
}: Props) {
  const [expandUrl, setExpandUrl] = useState(false);
  const { stream, info, error } = item;
  const { url, headers } = stream;
  const domain = getDomain(url);
  const displayUrl = expandUrl ? url : url.replace(/^https?:\/\//, "");

  const makeLink = (u: string, quality?: string): SavedLink => ({
    id: normalizeUrl(u),
    url: u,
    title: baseName,
    quality,
    pageUrl,
    headers: storableHeaders(headers),
    savedAt: Date.now(),
  });

  const isMaster = info?.type === "master";

  const statusLabel =
    info?.type === "master"
      ? `Master · ${info.variants.length} qualities`
      : info?.type === "dash"
        ? `DASH · ${info.reps.filter((r) => r.kind === "video").length} video qualities`
        : info?.type === "media"
          ? "Media playlist"
          : "Unknown playlist";

  return (
    <div className="stream-card">
      <div className="stream-header">
        <div className="stream-domain-row">
          <span className="domain-name">{domain || "Stream"}</span>
          <div className="stream-header-right">
            <span className="stream-status-text">{statusLabel}</span>
            <MoreMenu title="Stream options" buttonClassName="btn-icon-square sm">
              {(close) => (
                <>
                  <button
                    type="button"
                    className="menu-item"
                    onClick={() => {
                      setExpandUrl((v) => !v);
                      close();
                    }}
                  >
                    {expandUrl ? "Collapse URL" : "Show full URL"}
                  </button>
                  <button
                    type="button"
                    className="menu-item"
                    onClick={() => {
                      chrome.tabs.create({ url });
                      close();
                    }}
                  >
                    <IconExternal className="btn-icon" />
                    <span>Open playlist URL</span>
                  </button>
                </>
              )}
            </MoreMenu>
          </div>
        </div>
        <div
          className={`stream-url ${expandUrl ? "expanded" : ""}`}
          title={url}
        >
          {displayUrl}
        </div>
      </div>

      <div className="card-actions">
        <CopyButton
          label="Copy URL"
          className="btn-primary"
          getText={() => url}
        />
        <CopyButton
          label="ffmpeg"
          icon={<IconTerminal className="btn-icon" />}
          getText={() => ffmpegCmd(url, headers, baseName)}
          title="Copy ffmpeg command"
        />
        <SaveButton link={makeLink(url)} saved={saved} />
      </div>

      {error && <div className="err">Playlist fetch failed: {error}</div>}

      {isMaster && info.variants.length > 0 && (
        <div className="variants-list">
          {info.variants.map((v) => {
            const resInfo = parseResolution(v.resolution);
            const qualityName = resInfo?.text ?? v.resolution;
            const name = qualityName ? `${baseName} - ${qualityName}` : baseName;
            const isPlaying = playingKeys.has(normalizeUrl(v.url));
            const bitrate = formatBitrate(v.bandwidth);

            return (
              <div
                className={`variant-row ${isPlaying ? "is-playing" : ""}`}
                key={v.url}
              >
                <div className="variant-meta">
                  {resInfo?.text && (
                    <span className="variant-quality">{resInfo.text}</span>
                  )}
                  {bitrate && <span className="bitrate-label">{bitrate}</span>}
                  {isPlaying && (
                    <span className="playing-label">
                      <span className="pulse-dot" />
                      Playing
                    </span>
                  )}
                </div>

                <div className="variant-actions">
                  <CopyButton
                    label="URL"
                    iconOnly
                    getText={() => v.url}
                    title="Copy stream URL"
                  />
                  <CopyButton
                    label="ffmpeg"
                    iconOnly
                    icon={<IconTerminal className="btn-icon" />}
                    getText={() => ffmpegCmd(v.url, headers, name)}
                    title="Copy ffmpeg download command"
                  />
                  <SaveButton
                    link={makeLink(v.url, qualityName)}
                    saved={saved}
                    iconOnly
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {info?.type === "dash" && (
        <div className="variants-list">
          {info.encrypted && (
            <div className="err">
              This manifest declares ContentProtection (encrypted or DRM). It may not be
              downloadable.
            </div>
          )}
          {info.reps.map((r, i) => {
            const resInfo = parseResolution(r.resolution);
            const bitrate = formatBitrate(r.bandwidth);

            return (
              <div className="variant-row" key={`${r.id}-${i}`}>
                <div className="variant-meta">
                  <span className="variant-quality">
                    {resInfo?.text ?? r.kind}
                  </span>
                  {bitrate && <span className="bitrate-label">{bitrate}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
