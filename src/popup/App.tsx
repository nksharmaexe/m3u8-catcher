import { useMemo, useState } from "react";
import { normalizeUrl, safeFilename } from "../lib";
import { UNSORTED } from "../types";
import { AutoSaveToggle } from "./AutoSaveToggle";
import { FolderBar } from "./FolderBar";
import { IconChevron, IconFilm } from "./Icons";
import { SavedList } from "./SavedList";
import { StreamCard } from "./StreamCard";
import { useSaved } from "./useSaved";
import { useSettings } from "./useSettings";
import { useStreams } from "./useStreams";

type Tab = "detected" | "saved";

export function App() {
  const state = useStreams();
  const saved = useSaved();
  const [tab, setTab] = useState<Tab>("detected");
  const [showHidden, setShowHidden] = useState(false);
  const { settings, update } = useSettings();
  const folderName =
    saved.folders.find((f) => f.id === saved.currentFolderId)?.name ??
    "Unsorted";

  const grouped = useMemo(() => {
    if (state.status !== "ready") return null;
    const { items } = state;

    const variantKeys = new Set<string>();
    for (const r of items) {
      if (r.info?.type !== "master") continue;
      for (const v of r.info.variants) variantKeys.add(normalizeUrl(v.url));
    }

    const isVariant = (url: string) => variantKeys.has(normalizeUrl(url));
    const hidden = items.filter((r) => isVariant(r.stream.url));

    return {
      visible: items.filter((r) => !isVariant(r.stream.url)),
      hidden,
      playingKeys: new Set(hidden.map((r) => normalizeUrl(r.stream.url))),
    };
  }, [state]);

  const baseName =
    state.status === "ready" ? safeFilename(state.title) : "output";
  const pageUrl = state.status === "ready" ? state.pageUrl : "";

  let detected: React.ReactNode;

  if (!grouped) {
    detected = (
      <div className="empty-state">
        <div className="spinner"></div>
        <div className="empty-desc">Inspecting media playlists…</div>
      </div>
    );
  } else if (state.status === "ready" && state.items.length === 0) {
    detected = (
      <div className="empty-state">
        <IconFilm className="empty-icon" />
        <div className="empty-title">No streams detected</div>
        <div className="empty-desc">
          Start playing a video on the current tab, then click the extension
          icon again.
        </div>
      </div>
    );
  } else {
    const shown = showHidden
      ? [...grouped.visible, ...grouped.hidden]
      : grouped.visible;
    const n = grouped.hidden.length;

    detected = (
      <>
        <div className="streams-list">
          {shown.map((item) => (
            <StreamCard
              key={item.stream.url}
              item={item}
              playingKeys={grouped.playingKeys}
              baseName={baseName}
              pageUrl={pageUrl}
              saved={saved}
            />
          ))}
        </div>

        {n > 0 && (
          <div className="footer-bar">
            <button
              type="button"
              className="btn-link"
              onClick={() => setShowHidden((s) => !s)}
            >
              <span>
                {showHidden
                  ? "Hide variant playlists"
                  : `Show ${n} hidden variant playlist${n > 1 ? "s" : ""}`}
              </span>
              <IconChevron
                open={showHidden}
                style={{
                  transform: showHidden ? "rotate(-90deg)" : "rotate(90deg)",
                  transition: "transform 0.15s ease",
                }}
              />
            </button>
          </div>
        )}
      </>
    );
  }

  const detectedCount = grouped?.visible.length ?? 0;
  const savedCount = saved.items.length;
  const visibleFolderCount = saved.folders.filter(
    (f) => f.id !== UNSORTED || saved.items.some((l) => saved.folderOf(l) === UNSORTED),
  ).length;
  const hasDash =
    state.status === "ready" &&
    state.items.some((r) => r.info?.type === "dash");

  return (
    <div className="app-container">
      {/* Top Header */}
      <header className="app-header">
        <div className="app-brand">
          <div className="app-logo">
            <IconFilm />
          </div>
          <span className="app-title">M3U8 Catcher</span>
        </div>
        {detectedCount > 0 && (
          <span className="badge-live">
            <span className="pulse-dot"></span>
            {detectedCount} active
          </span>
        )}
      </header>

      {/* Segmented Tab Controls */}
      <nav className="segmented-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "detected"}
          className={`tab-btn ${tab === "detected" ? "active" : ""}`}
          onClick={() => setTab("detected")}
        >
          <span>Detected</span>
          {detectedCount > 0 && (
            <span className="tab-pill">{detectedCount}</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "saved"}
          className={`tab-btn ${tab === "saved" ? "active" : ""}`}
          onClick={() => setTab("saved")}
        >
          <span>Saved</span>
          {savedCount > 0 && <span className="tab-pill">{savedCount}</span>}
        </button>
      </nav>

      {/* Main Content Area */}
      <main className="tab-content">
        {tab === "detected" ? (
          <>
            <FolderBar saved={saved} />
            <AutoSaveToggle
              enabled={settings.autoSave1080}
              folderName={folderName}
              onChange={(v) => update({ autoSave1080: v })}
            />
            {detected}
          </>
        ) : (
          <SavedList saved={saved} />
        )}
      </main>

      {/* Status Footer */}
      <footer className="app-footer">
        {tab === "detected" ? (
          <>
            <span>Listening for streams on this tab</span>
            <span>{hasDash ? "HLS / DASH" : "HLS / M3U8"}</span>
          </>
        ) : (
          <>
            <span>
              {savedCount} stream{savedCount === 1 ? "" : "s"} in{" "}
              {visibleFolderCount} folder{visibleFolderCount === 1 ? "" : "s"}
            </span>
            <span>Stored locally</span>
          </>
        )}
      </footer>
    </div>
  );
}
