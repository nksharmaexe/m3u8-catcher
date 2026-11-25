export const WANTED_HEADERS = [
  "referer",
  "origin",
  "cookie",
  "user-agent",
  "authorization",
] as const;

export type WantedHeader = (typeof WANTED_HEADERS)[number];
export type HeaderMap = Partial<Record<WantedHeader, string>>;

export interface Stream {
  url: string;
  headers: HeaderMap;
  time: number;
}

export interface Variant {
  url: string;
  bandwidth: number;
  resolution?: string;
  codecs?: string;
}

export interface DashRep {
  id: string;
  kind: "video" | "audio" | "other";
  bandwidth: number;
  resolution?: string;
  codecs?: string;
}

export type PlaylistInfo =
  | { type: "master"; variants: Variant[] }
  | { type: "media" }
  | { type: "dash"; reps: DashRep[]; encrypted: boolean };

export const tabKey = (tabId: number) => `tab_${tabId}`;

export interface Inspected {
  stream: Stream;
  info: PlaylistInfo | null;
  error?: string;
}

export interface Folder {
  id: string;
  name: string;
  createdAt: number;
}

export interface SavedLink {
  id: string; // normalized URL
  url: string;
  title: string;
  quality?: string;
  pageUrl: string;
  headers: HeaderMap;
  savedAt: number;
  folderId?: string; // missing = Unsorted (links saved before folders existed)
  auto?: boolean; // saved by the auto-save setting
}

export const SAVED_KEY = "saved_links";
export const FOLDERS_KEY = "saved_folders";
export const CURRENT_FOLDER_KEY = "current_folder";
export const UNSORTED = "unsorted";

export interface Settings {
  autoSave1080: boolean;
}
export const DEFAULT_SETTINGS: Settings = { autoSave1080: false };
export const SETTINGS_KEY = "settings";
