import { useCallback, useEffect, useState } from "react";
import type { Tab } from "../components/Nav";

const HASH_TO_TAB: Record<string, Tab> = {
  home: "combined",
  schedule: "today",
  tasks: "todos",
  focus: "focus",
  exams: "exams",
  settings: "settings",
};

const TAB_TO_HASH: Record<Tab, string> = {
  combined: "home",
  today: "schedule",
  todos: "tasks",
  focus: "focus",
  exams: "exams",
  settings: "settings",
};

export function readHashQueryParam(key: string): string | null {
  const raw = window.location.hash;
  const qIndex = raw.indexOf("?");
  if (qIndex === -1) return null;
  const params = new URLSearchParams(raw.slice(qIndex + 1));
  return params.get(key);
}

export interface ScheduleNavParams {
  view?: "day" | "week" | "plan";
  date?: string;
  exam?: string;
  module?: string;
}

export function navigateToSchedule(params?: ScheduleNavParams): void {
  if (!params) {
    window.location.hash = "#/schedule";
    return;
  }
  const qs = new URLSearchParams();
  if (params.view) qs.set("view", params.view);
  if (params.date) qs.set("date", params.date);
  if (params.exam) qs.set("exam", params.exam);
  if (params.module) qs.set("module", params.module);
  const query = qs.toString();
  window.location.hash = query ? `#/schedule?${query}` : "#/schedule";
}

export function navigateToScheduleDate(date: string): void {
  navigateToSchedule({ date });
}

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
