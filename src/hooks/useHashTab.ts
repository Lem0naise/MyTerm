import { useCallback, useEffect, useState } from "react";
import type { Tab } from "../components/Nav";

const HASH_TO_TAB: Record<string, Tab> = {
  home: "combined",
  schedule: "today",
  tasks: "todos",
  focus: "focus",
  settings: "settings",
};

const TAB_TO_HASH: Record<Tab, string> = {
  combined: "home",
  today: "schedule",
  todos: "tasks",
  focus: "focus",
  settings: "settings",
};

function readHash(): Tab {
  const hash = window.location.hash.replace(/^#\/?/, "").split("?")[0];
  const segment = hash.split("/")[0];
  return HASH_TO_TAB[segment] ?? "combined";
}

/** Tiny hash router so tabs survive refresh and browser back/forward works. */
export function useHashTab(): [Tab, (tab: Tab) => void] {
  const [tab, setTabState] = useState<Tab>(readHash);

  useEffect(() => {
    const onHashChange = () => setTabState(readHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const setTab = useCallback((next: Tab) => {
    const nextHash = `#/${TAB_TO_HASH[next]}`;
    setTabState(next);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, []);

  return [tab, setTab];
}
