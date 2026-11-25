import { useCallback, useEffect, useState } from "react";
import { DEFAULT_SETTINGS, SETTINGS_KEY } from "../types";
import type { Settings } from "../types";

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  useEffect(() => {
    void chrome.storage.local.get(SETTINGS_KEY).then((d) =>
      setSettings({ ...DEFAULT_SETTINGS, ...d[SETTINGS_KEY] }),
    );
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      const c = changes[SETTINGS_KEY];
      if (area === "local" && c) setSettings({ ...DEFAULT_SETTINGS, ...c.newValue });
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    void (async () => {
      const d = await chrome.storage.local.get(SETTINGS_KEY);
      await chrome.storage.local.set({
        [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...d[SETTINGS_KEY], ...patch },
      });
    })();
  }, []);

  return { settings, update };
}