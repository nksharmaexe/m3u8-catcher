import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { buildBatchScript, ffmpegCmd, safeFilename } from "../lib";
import type { ReorderTarget } from "../savedStore";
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
  IconGripVertical,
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

interface ActiveDrag {
  link: SavedLink;
  sourceFolderId: string;
  offsetX: number;
  offsetY: number;
  width: number;
  initX: number;
  initY: number;
}

const sameTarget = (a: ReorderTarget | null, b: ReorderTarget | null) =>
  a?.folderId === b?.folderId &&
  a?.targetId === b?.targetId &&
  a?.position === b?.position;

function findDropTarget(
  container: HTMLElement | null,
  clientY: number,
  draggedId: string,
  sourceFolderId: string,
  folderLinks: Map<string, SavedLink[]>,
): ReorderTarget | null {
  if (!container) return null;

  const linkEls = container.querySelectorAll<HTMLElement>("[data-link-id]");
  for (const el of linkEls) {
    const rect = el.getBoundingClientRect();
    if (clientY < rect.top || clientY > rect.bottom) continue;

    const targetId = el.dataset.linkId;
    const folderId = el.dataset.folderId;
    if (!targetId || !folderId) continue;
    if (targetId === draggedId) return null;

    const position = clientY < rect.top + rect.height / 2 ? "before" : "after";
    if (folderId === sourceFolderId) {
      const list = folderLinks.get(folderId) ?? [];
      const dIdx = list.findIndex((l) => l.id === draggedId);
      const tIdx = list.findIndex((l) => l.id === targetId);
      if (
        dIdx !== -1 &&
        tIdx !== -1 &&
        ((position === "before" && tIdx === dIdx + 1) ||
          (position === "after" && tIdx === dIdx - 1))
      ) {
        return null;
      }
    }
    return { folderId, targetId, position };
  }

  const folderEls = container.querySelectorAll<HTMLElement>(
    "[data-folder-drop-id]",
  );
  for (const el of folderEls) {
    const rect = el.getBoundingClientRect();
    if (clientY < rect.top || clientY > rect.bottom) continue;
    const folderId = el.dataset.folderDropId;
    return folderId && folderId !== sourceFolderId ? { folderId } : null;
  }

  return null;
}

function LinkRow({
  link,
  saved,
  isDragging,
  dropPosition,
  onStartDrag,
}: {
  link: SavedLink;
  saved: SavedApi;
  isDragging: boolean;
  dropPosition?: "before" | "after";
  onStartDrag: (e: ReactPointerEvent<HTMLButtonElement>, link: SavedLink) => void;
}) {
  const currentFolderId = saved.folderOf(link);
  const rowClass = [
    "saved-item",
    isDragging && "is-dragging",
    dropPosition === "before" && "drop-before",
    dropPosition === "after" && "drop-after",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={rowClass}
      data-link-id={link.id}
      data-folder-id={currentFolderId}
    >
      <button
        type="button"
        className="drag-handle"
        title="Drag to reorder"
        aria-label="Drag to reorder"
        onPointerDown={(e) => onStartDrag(e, link)}
      >
        <IconGripVertical className="btn-icon" />
      </button>

      <div className="saved-item-body">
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
    </div>
  );
}

function FolderSection({
  folder,
  links,
  saved,
  draggedId,
  dropTarget,
  onStartDrag,
}: {
  folder: Folder;
  links: SavedLink[];
  saved: SavedApi;
  draggedId: string | null;
  dropTarget: ReorderTarget | null;
  onStartDrag: (e: ReactPointerEvent<HTMLButtonElement>, link: SavedLink) => void;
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

  const isDropFolder =
    dropTarget?.folderId === folder.id && !dropTarget.targetId;

  return (
    <section className="folder">
      <div
        className={`folder-head${isDropFolder ? " drop-folder" : ""}`}
        data-folder-drop-id={folder.id}
        onClick={toggleOpen}
      >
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
              <LinkRow
                key={l.id}
                link={l}
                saved={saved}
                isDragging={draggedId === l.id}
                dropPosition={
                  dropTarget?.targetId === l.id ? dropTarget.position : undefined
                }
                onStartDrag={onStartDrag}
              />
            ))}
          </div>
        ) : (
          <div
            className={`empty-sub${isDropFolder ? " drop-folder" : ""}`}
            data-folder-drop-id={folder.id}
          >
            No items in this folder
          </div>
        ))}
    </section>
  );
}

export function SavedList({ saved }: { saved: SavedApi }) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);
  const [dropTarget, setDropTarget] = useState<ReorderTarget | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const dropTargetRef = useRef<ReorderTarget | null>(null);
  const { items, folders } = saved;

  const groups = useMemo(
    () =>
      folders
        .map((folder) => ({
          folder,
          links: items.filter((l) => saved.folderOf(l) === folder.id),
        }))
        .filter((g) => g.folder.id !== UNSORTED || g.links.length > 0),
    [folders, items, saved],
  );

  const folderLinksMap = useMemo(
    () => new Map(groups.map((g) => [g.folder.id, g.links])),
    [groups],
  );
  const folderLinksRef = useRef(folderLinksMap);
  folderLinksRef.current = folderLinksMap;

  const reorderRef = useRef(saved.reorder);
  reorderRef.current = saved.reorder;

  const dragSessionRef = useRef<{
    link: SavedLink;
    sourceFolderId: string;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    width: number;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    const finish = (commit: boolean) => {
      const session = dragSessionRef.current;
      if (!session) return;
      if (commit && session.active && dropTargetRef.current) {
        reorderRef.current(session.link.id, dropTargetRef.current);
      }
      dragSessionRef.current = null;
      dropTargetRef.current = null;
      setActiveDrag(null);
      setDropTarget(null);
      document.body.classList.remove("is-reordering");
    };

    const onPointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;

      if (!session.active) {
        if (Math.hypot(e.clientX - session.startX, e.clientY - session.startY) < 4) {
          return;
        }
        session.active = true;
        document.body.classList.add("is-reordering");
        setActiveDrag({
          link: session.link,
          sourceFolderId: session.sourceFolderId,
          offsetX: session.offsetX,
          offsetY: session.offsetY,
          width: session.width,
          initX: e.clientX - session.offsetX,
          initY: e.clientY - 17,
        });
      }

      if (previewRef.current) {
        previewRef.current.style.transform = `translate3d(${e.clientX - session.offsetX}px, ${e.clientY - 17}px, 0)`;
      }

      if (e.clientY < 32) {
        window.scrollBy(0, -8);
      } else if (e.clientY > window.innerHeight - 32) {
        window.scrollBy(0, 8);
      }

      const next = findDropTarget(
        listRef.current,
        e.clientY,
        session.link.id,
        session.sourceFolderId,
        folderLinksRef.current,
      );
      if (!sameTarget(dropTargetRef.current, next)) {
        dropTargetRef.current = next;
        setDropTarget(next);
      }
    };

    const onPointerUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish(false);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("blur", onCancel);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("blur", onCancel);
      window.removeEventListener("keydown", onKeyDown);
      document.body.classList.remove("is-reordering");
    };
  }, []);

  const handleStartDrag = (
    e: ReactPointerEvent<HTMLButtonElement>,
    link: SavedLink,
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const row = e.currentTarget.closest(".saved-item");
    if (!row) return;
    const rect = row.getBoundingClientRect();
    dragSessionRef.current = {
      link,
      sourceFolderId: saved.folderOf(link),
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      active: false,
    };
  };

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

      <div className="folders-list" ref={listRef}>
        {groups.map(({ folder, links }) => (
          <FolderSection
            key={folder.id}
            folder={folder}
            links={links}
            saved={saved}
            draggedId={activeDrag?.link.id ?? null}
            dropTarget={dropTarget}
            onStartDrag={handleStartDrag}
          />
        ))}
      </div>

      {activeDrag && (
        <div
          ref={previewRef}
          className="drag-preview"
          style={{
            width: activeDrag.width,
            transform: `translate3d(${activeDrag.initX}px, ${activeDrag.initY}px, 0)`,
          }}
        >
          <IconGripVertical className="drag-preview-grip" />
          <span className="saved-title">{activeDrag.link.title}</span>
          {activeDrag.link.quality && (
            <span className="quality-pill">{activeDrag.link.quality}</span>
          )}
        </div>
      )}
    </>
  );
}
