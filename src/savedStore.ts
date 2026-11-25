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