import { useState } from "react";
import { buildBatchScript, ffmpegCmd, safeFilename } from "../lib";
import { UNSORTED } from "../types";
import type { Folder, SavedLink } from "../types";
import { CopyButton } from "./CopyButton";
import { downloadJson, downloadText } from "./download";
import {
  IconCheck,
  IconChevron,
  IconCopy,
  IconDownload,
  IconExternal,
  IconFolder,
  IconTerminal,
  IconTrash,
} from "./Icons";
import { MoreMenu } from "./Menu";
import type { SavedApi } from "./useSaved";

const nameFor = (l: SavedLink) =>
  l.quality ? `${l.title} - ${l.quality}` : l.title;

const cmdFor = (l: SavedLink) => ffmpegCmd(l.url, l.headers, nameFor(l));

const formatSavedDate = (ts: number) => {
  const d = new Date(ts);
  const date = d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const time = d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `Saved ${date}, ${time}`;
};

const exportFolder = (folder: Folder, links: SavedLink[]) => ({
  folder: folder.name,
  exportedAt: new Date().toISOString(),
  count: links.length,
  links: links.map((l) => ({
    title: l.title,
    quality: l.quality ?? null,
    url: l.url,
    pageUrl: l.pageUrl,
    savedAt: new Date(l.savedAt).toISOString(),
    headers: l.headers,
    ffmpeg: cmdFor(l),
  })),
});

const exportAllData = (
  folders: Folder[],
  items: SavedLink[],
  folderOf: (l: SavedLink) => string,
) => ({
  exportedAt: new Date().toISOString(),
  totalItems: items.length,
  folders: folders.map((f) => ({
    name: f.name,
    links: items
      .filter((l) => folderOf(l) === f.id)
      .map((l) => ({
        title: l.title,
        quality: l.quality ?? null,
        url: l.url,
        pageUrl: l.pageUrl,
        savedAt: new Date(l.savedAt).toISOString(),
        headers: l.headers,
        ffmpeg: cmdFor(l),
      })),
  })),
});

function LinkRow({ link, saved }: { link: SavedLink; saved: SavedApi }) {
  const currentFolderId = saved.folderOf(link);

  return (
    <div className="saved-item">
      <div className="saved-title-row" title={link.url}>
        <span className="saved-title">{link.title}</span>
        <div className="saved-badges">
          {link.auto && (
            <span className="tag auto-tag" title="Saved by auto-save">
              Auto
            </span>
          )}
          {link.quality && (
            <span className="quality-pill">{link.quality}</span>
          )}
        </div>
      </div>

      <div className="meta">{formatSavedDate(link.savedAt)}</div>

      <div className="saved-actions-row">
        <div className="saved-actions-left">
          <CopyButton
            label="Copy URL"
            className="btn-ghost"
            getText={() => link.url}
          />
          <CopyButton
            label="ffmpeg"
            className="btn-ghost"
            icon={<IconTerminal className="btn-icon" />}
            getText={() => cmdFor(link)}
            title="Copy ffmpeg command"
          />
        </div>
        <div className="saved-actions-right">
          {link.pageUrl && (
            <button
              type="button"
              className="btn-ghost btn-icon-only"
              onClick={() => chrome.tabs.create({ url: link.pageUrl })}
              title="Open original video page"
              aria-label="Open original video page"
            >
              <IconExternal className="btn-icon" />
            </button>
          )}
          <MoreMenu title="Link actions" buttonClassName="btn-ghost btn-icon-only">
            {(close) => (
              <>
                <div className="menu-section-label">Move to folder</div>
                {saved.folders.map((f) => {
                  const active = f.id === currentFolderId;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      className={`menu-item ${active ? "active" : ""}`}
                      onClick={() => {
                        if (!active) saved.move(link.id, f.id);
                        close();
                      }}
                    >
                      <IconFolder className="btn-icon" />
                      <span className="menu-item-label">{f.name}</span>
                      {active && <IconCheck className="btn-icon ml-auto" />}
                    </button>
                  );
                })}
                <div className="menu-divider" />
                <button
                  type="button"
                  className="menu-item danger"
                  onClick={() => {
                    saved.remove(link.id);
                    close();
                  }}
                >
                  <IconTrash className="btn-icon" />
                  <span>Remove</span>
                </button>
              </>
            )}
          </MoreMenu>
        </div>
      </div>
    </div>
  );
}

function FolderSection({
  folder,
  links,
  saved,
}: {
  folder: Folder;
  links: SavedLink[];
  saved: SavedApi;
}) {
  // Only the folder new saves go to starts open; a manual toggle overrides that
  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const open = manualOpen ?? folder.id === saved.currentFolderId;
  const toggleOpen = () => setManualOpen(!open);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(folder.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isUnsorted = folder.id === UNSORTED;

  const commitRename = () => {
    const n = name.trim();
    if (n && n !== folder.name) saved.renameFolder(folder.id, n);
    setRenaming(false);
  };

  return (
    <section className="folder">
      <div className="folder-head" onClick={toggleOpen}>
        <button
          type="button"
          className="folder-toggle"
          aria-label={open ? "Collapse folder" : "Expand folder"}
          onClick={(e) => {
            e.stopPropagation();
            toggleOpen();
          }}
        >
          <IconChevron open={open} />
        </button>

        <IconFolder className="folder-icon" />

        {renaming ? (
          <input
            autoFocus
            className="folder-rename-input"
            value={name}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") setRenaming(false);
            }}
          />
        ) : (
          <div className="folder-name-wrap">
            <span className="folder-name">{folder.name}</span>
          </div>
        )}

        <div className="folder-head-right">
          <span className="count-text">{links.length}</span>
          {(links.length > 0 || !isUnsorted) && (
            <MoreMenu title="Folder actions" buttonClassName="btn-ghost btn-icon-only">
              {(close) => (
                <>
                  {links.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="menu-item"
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            links.map((l) => l.url).join("\n"),
                          );
                          close();
                        }}
                      >
                        <IconCopy className="btn-icon" />
                        <span>Copy URLs</span>
                      </button>
                      <button
                        type="button"
                        className="menu-item"
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            links.map(cmdFor).join("\n"),
                          );
                          close();
                        }}
                      >
                        <IconTerminal className="btn-icon" />
                        <span>Copy ffmpeg</span>
                      </button>
                      <button
                        type="button"
                        className="menu-item"
                        onClick={() => {
                          downloadJson(
                            `${safeFilename(folder.name, "folder")}.json`,
                            exportFolder(folder, links),
                          );
                          close();
                        }}
                      >
                        <IconDownload className="btn-icon" />
                        <span>Export JSON</span>
                      </button>
                      <button
                        type="button"
                        className="menu-item"
                        onClick={() => {
                          downloadText(
                            `${safeFilename(folder.name, "folder")}.sh`,
                            buildBatchScript(
                              [{ folderName: folder.name, links }],
                              "sh",
                            ),
                          );
                          close();
                        }}
                      >
                        <IconTerminal className="btn-icon" />
                        <span>Export .sh script</span>
                      </button>
                      <button
                        type="button"
                        className="menu-item"
                        onClick={() => {
                          downloadText(
                            `${safeFilename(folder.name, "folder")}.bat`,
                            buildBatchScript(
                              [{ folderName: folder.name, links }],
                              "bat",
                            ),
                          );
                          close();
                        }}
                      >
                        <IconTerminal className="btn-icon" />
                        <span>Export .bat script</span>
                      </button>
                    </>
                  )}
                  {!isUnsorted && (
                    <>
                      {links.length > 0 && <div className="menu-divider" />}
                      <button
                        type="button"
                        className="menu-item"
                        onClick={() => {
                          setName(folder.name);
                          setRenaming(true);
                          close();
                        }}
                      >
                        <span>Rename</span>
                      </button>
                      <button
                        type="button"
                        className="menu-item danger"
                        onClick={() => {
                          if (confirmDelete) {
                            saved.deleteFolder(folder.id);
                            close();
                          } else {
                            setConfirmDelete(true);
                            setTimeout(() => setConfirmDelete(false), 2500);
                          }
                        }}
                      >
                        <IconTrash className="btn-icon" />
                        <span>
                          {confirmDelete ? "Confirm delete?" : "Delete folder"}
                        </span>
                      </button>
                    </>
                  )}
                </>
              )}
            </MoreMenu>
          )}
        </div>
      </div>

      {open &&
        (links.length ? (
          <div className="folder-items">
            {links.map((l) => (
              <LinkRow key={l.id} link={l} saved={saved} />
            ))}
          </div>
        ) : (
          <div className="empty-sub">No items in this folder</div>
        ))}
    </section>
  );
}

export function SavedList({ saved }: { saved: SavedApi }) {
  const [confirmClear, setConfirmClear] = useState(false);
  const { items, folders } = saved;

  if (!items.length && folders.length <= 1) {
    return (
      <div className="empty-state">
        <IconFolder className="empty-icon" />
        <div className="empty-title">No saved streams yet</div>
        <div className="empty-desc">
          Click <strong>Save</strong> on any detected stream or variant to
          organize them here.
        </div>
      </div>
    );
  }

  const groups = folders
    .map((folder) => ({
      folder,
      links: items.filter((l) => saved.folderOf(l) === folder.id),
    }))
    .filter((g) => g.folder.id !== UNSORTED || g.links.length > 0);

  const handleExportAll = () => {
    downloadJson(
      "m3u8-catcher-backup.json",
      exportAllData(folders, items, (l) => saved.folderOf(l)),
    );
  };

  return (
    <>
      <div className="toolbar">
        <CopyButton
          label="Copy URLs"
          getText={() => items.map((l) => l.url).join("\n")}
        />
        <button
          type="button"
          className="btn-action"
          onClick={handleExportAll}
          title="Download all folders and links as a single JSON file"
        >
          <IconDownload className="btn-icon" />
          <span>Export all</span>
        </button>
        <div className="ml-auto">
          <MoreMenu title="Saved list options">
            {(close) => (
              <>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    void navigator.clipboard.writeText(
                      items.map(cmdFor).join("\n"),
                    );
                    close();
                  }}
                >
                  <IconTerminal className="btn-icon" />
                  <span>Copy all ffmpeg</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    downloadText(
                      "m3u8-catcher-download.sh",
                      buildBatchScript(
                        groups.map((g) => ({
                          folderName: g.folder.name,
                          links: g.links,
                        })),
                        "sh",
                      ),
                    );
                    close();
                  }}
                >
                  <IconDownload className="btn-icon" />
                  <span>Export all (.sh)</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    downloadText(
                      "m3u8-catcher-download.bat",
                      buildBatchScript(
                        groups.map((g) => ({
                          folderName: g.folder.name,
                          links: g.links,
                        })),
                        "bat",
                      ),
                    );
                    close();
                  }}
                >
                  <IconDownload className="btn-icon" />
                  <span>Export all (.bat)</span>
                </button>
                <div className="menu-divider" />
                <button
                  type="button"
                  className="menu-item danger"
                  onClick={() => {
                    if (confirmClear) {
                      saved.clear();
                      setConfirmClear(false);
                      close();
                    } else {
                      setConfirmClear(true);
                      setTimeout(() => setConfirmClear(false), 2500);
                    }
                  }}
                >
                  <IconTrash className="btn-icon" />
                  <span>
                    {confirmClear ? "Click again to confirm" : "Clear all"}
                  </span>
                </button>
              </>
            )}
          </MoreMenu>
        </div>
      </div>

      <div className="folders-list">
        {groups.map(({ folder, links }) => (
          <FolderSection
            key={folder.id}
            folder={folder}
            links={links}
            saved={saved}
          />
        ))}
      </div>
    </>
  );
}
