import { useEffect, useState } from "react";
import { inspectPlaylist } from "../lib";
import { tabKey } from "../types";
import type { Inspected, Stream } from "../types";

export type StreamsState =
  | { status: "loading" }
  | { status: "ready"; items: Inspected[]; title: string; pageUrl: string };

async function inspectAll(list: Stream[]): Promise<Inspected[]> {
  return Promise.all(
    list.map(async (stream): Promise<Inspected> => {
      try {
        return { stream, info: await inspectPlaylist(stream.url) };
      } catch (err: unknown) {
        return {
          stream,
          info: null,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }),
  );
}

export function useStreams(): StreamsState {
  const [state, setState] = useState<StreamsState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (tab?.id === undefined) {
        if (!cancelled)
          setState({ status: "ready", items: [], title: "", pageUrl: "" });
        return;
      }

      const key = tabKey(tab.id);
      const data = await chrome.storage.session.get(key);
      const list: Stream[] = data[key] ?? [];
      const items = await inspectAll(list);

      if (!cancelled) {
        setState({
          status: "ready",
          items,
          title: tab.title ?? "",
          pageUrl: tab.url ?? "",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
