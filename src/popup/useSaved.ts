import { useCallback, useEffect, useMemo, useState } from "react";
import { CURRENT_FOLDER_KEY, FOLDERS_KEY, SAVED_KEY, UNSORTED } from "../types";
import type { Folder, SavedLink } from "../types";
import { readAll, reorderLinks, withSavedLock } from "../savedStore";
import type { ReorderTarget } from "../savedStore";

const UNSORTED_FOLDER: Folder = {
  id: UNSORTED,
  name: "Unsorted",
  createdAt: 0,
};

export interface SavedApi {
  items: SavedLink[];
  folders: Folder[]; // Unsorted first, then your folders
  currentFolderId: string; // where new saves go
  has: (id: string) => boolean;
  folderOf: (link: SavedLink) => string;
  save: (link: SavedLink) => void;
  remove: (id: string) => void;
  move: (id: string, folderId: string) => void;
  reorder: (id: string, target: ReorderTarget) => void;
  clear: () => void;
  setCurrentFolder: (folderId: string) => void;
  addFolder: (name: string) => Promise<void>;
  renameFolder: (id: string, name: string) => void;
  deleteFolder: (id: string) => void;
}

export function useSaved(): SavedApi {
  const [items, setItems] = useState<SavedLink[]>([]);
  const [userFolders, setUserFolders] = useState<Folder[]>([]);
  const [current, setCurrent] = useState<string>(UNSORTED);

  useEffect(() => {
    readAll().then((r) => {
      setItems(r.links);
      setUserFolders(r.folders);
      setCurrent(r.current);
    });

    const onChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area !== "local") return;
      const links = changes[SAVED_KEY];
      const folders = changes[FOLDERS_KEY];
      const cur = changes[CURRENT_FOLDER_KEY];
      if (links) setItems((links.newValue as SavedLink[] | undefined) ?? []);
      if (folders)
        setUserFolders((folders.newValue as Folder[] | undefined) ?? []);
      if (cur) setCurrent((cur.newValue as string | undefined) ?? UNSORTED);
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);

  const folders = useMemo(
    () => [UNSORTED_FOLDER, ...userFolders],
    [userFolders],
  );
  const folderIds = useMemo(() => new Set(folders.map((f) => f.id)), [folders]);
  const ids = useMemo(() => new Set(items.map((i) => i.id)), [items]);

  const currentFolderId = folderIds.has(current) ? current : UNSORTED;

  const has = useCallback((id: string) => ids.has(id), [ids]);

  const folderOf = useCallback(
    (link: SavedLink) =>
      link.folderId && folderIds.has(link.folderId) ? link.folderId : UNSORTED,
    [folderIds],
  );

  const save = useCallback((link: SavedLink) => {
    void withSavedLock(async () => {
      const { links, current } = await readAll();
      // Appended at the end, so lectures stay in the order you saved them
      const next = [
        ...links.filter((l) => l.id !== link.id),
        { ...link, folderId: current },
      ];
      await chrome.storage.local.set({ [SAVED_KEY]: next });
    });
  }, []);

  const remove = useCallback((id: string) => {
    void withSavedLock(async () => {
      const { links } = await readAll();
      await chrome.storage.local.set({
        [SAVED_KEY]: links.filter((l) => l.id !== id),
      });
    });
  }, []);

  const move = useCallback((id: string, folderId: string) => {
    void withSavedLock(async () => {
      const { links } = await readAll();
      await chrome.storage.local.set({
        [SAVED_KEY]: links.map((l) => (l.id === id ? { ...l, folderId } : l)),
      });
    });
  }, []);

  const reorder = useCallback((id: string, target: ReorderTarget) => {
    setItems((prev) => reorderLinks(prev, id, target) ?? prev);
    void withSavedLock(async () => {
      const { links } = await readAll();
      const next = reorderLinks(links, id, target);
      if (next) await chrome.storage.local.set({ [SAVED_KEY]: next });
    });
  }, []);

  const clear = useCallback(() => {
    void chrome.storage.local.set({ [SAVED_KEY]: [] });
  }, []);

  const setCurrentFolder = useCallback((folderId: string) => {
    void chrome.storage.local.set({ [CURRENT_FOLDER_KEY]: folderId });
  }, []);

  const addFolder = useCallback(async (name: string) => {
    await withSavedLock(async () => {
      const folder: Folder = {
        id: crypto.randomUUID(),
        name,
        createdAt: Date.now(),
      };
      const { folders } = await readAll();
      await chrome.storage.local.set({
        [FOLDERS_KEY]: [...folders, folder],
        [CURRENT_FOLDER_KEY]: folder.id, // new folder becomes the save target
      });
    });
  }, []);

  const renameFolder = useCallback((id: string, name: string) => {
    void withSavedLock(async () => {
      const { folders } = await readAll();
      await chrome.storage.local.set({
        [FOLDERS_KEY]: folders.map((f) => (f.id === id ? { ...f, name } : f)),
      });
    });
  }, []);

  const deleteFolder = useCallback((id: string) => {
    void withSavedLock(async () => {
      const { links, folders, current } = await readAll();
      await chrome.storage.local.set({
        [FOLDERS_KEY]: folders.filter((f) => f.id !== id),
        // Links from the deleted folder are kept, moved to Unsorted
        [SAVED_KEY]: links.map((l) =>
          l.folderId === id ? { ...l, folderId: UNSORTED } : l,
        ),
        [CURRENT_FOLDER_KEY]: current === id ? UNSORTED : current,
      });
    });
  }, []);

  return {
    items,
    folders,
    currentFolderId,
    has,
    folderOf,
    save,
    remove,
    move,
    reorder,
    clear,
    setCurrentFolder,
    addFolder,
    renameFolder,
    deleteFolder,
  };
}
