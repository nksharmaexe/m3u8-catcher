import { CURRENT_FOLDER_KEY, FOLDERS_KEY, SAVED_KEY, UNSORTED } from "./types";
import type { Folder, SavedLink } from "./types";

export async function readAll() {
  const d = await chrome.storage.local.get([SAVED_KEY, FOLDERS_KEY, CURRENT_FOLDER_KEY]);
  return {
    links: (d[SAVED_KEY] as SavedLink[] | undefined) ?? [],
    folders: (d[FOLDERS_KEY] as Folder[] | undefined) ?? [],
    current: (d[CURRENT_FOLDER_KEY] as string | undefined) ?? UNSORTED,
  };
}

/** One lock shared by the popup and the service worker. */
export const withSavedLock = async <T>(fn: () => Promise<T>): Promise<T> =>
  navigator.locks.request("m3u8-saved", fn);

/** Saves into the current folder. Returns false if it was already saved. */
export function saveLink(link: SavedLink): Promise<boolean> {
  return withSavedLock(async () => {
    const { links, folders, current } = await readAll();
    if (links.some((l) => l.id === link.id)) return false;

    const folderId =
      current === UNSORTED || folders.some((f) => f.id === current) ? current : UNSORTED;

    await chrome.storage.local.set({ [SAVED_KEY]: [...links, { ...link, folderId }] });
    return true;
  });
}

export function patchLink(id: string, patch: Partial<SavedLink>): Promise<void> {
  return withSavedLock(async () => {
    const { links } = await readAll();
    if (!links.some((l) => l.id === id)) return; // removed in the meantime
    await chrome.storage.local.set({
      [SAVED_KEY]: links.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    });
  });
}

export interface ReorderTarget {
  folderId: string;
  targetId?: string;
  position?: "before" | "after";
}

/**
 * Moves `draggedId` to `target.folderId`, optionally before or after `target.targetId`.
 * Returns `null` if `draggedId` is missing or if the move produces no change.
 */
export function reorderLinks(
  links: SavedLink[],
  draggedId: string,
  target: ReorderTarget,
): SavedLink[] | null {
  const dragged = links.find((l) => l.id === draggedId);
  if (!dragged) return null;

  const updated: SavedLink = { ...dragged, folderId: target.folderId };
  const remaining = links.filter((l) => l.id !== draggedId);

  let insertIndex = remaining.length;
  if (target.targetId && target.targetId !== draggedId) {
    const targetIdx = remaining.findIndex((l) => l.id === target.targetId);
    if (targetIdx !== -1) {
      insertIndex = target.position === "after" ? targetIdx + 1 : targetIdx;
    }
  }

  const next = [
    ...remaining.slice(0, insertIndex),
    updated,
    ...remaining.slice(insertIndex),
  ];

  const unchanged =
    next.length === links.length &&
    next.every((l, i) => {
      const prev = links[i];
      return prev !== undefined && l.id === prev.id && l.folderId === prev.folderId;
    });
  return unchanged ? null : next;
}