import { useEffect } from "react";
import { useTaskEditor } from "./tasks/taskModalsContext";
import type { Tab } from "./Nav";

/**
 * App-wide keyboard shortcuts. Ignored while typing so they never hijack form
 * input; individual views add contextual shortcuts (e.g. search).
 */
export function GlobalHotkeys({ onTab }: { onTab: (tab: Tab) => void }) {
  const { openCreateTask } = useTaskEditor();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const active = document.activeElement;
      const tag = active?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (active instanceof HTMLElement && active.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // Let dialogs own their keys (Escape/N while typing in a sheet).
      if (document.querySelector('[role="dialog"]')) return;

      const map: Record<string, Tab> = {
        "1": "combined",
        "2": "today",
        "3": "todos",
        "4": "focus",
        "5": "exams",
        "6": "settings",
      };
      if (map[event.key]) {
        onTab(map[event.key]);
        return;
      }
      if (event.key === "n" || event.key === "N") {
        event.preventDefault();
        openCreateTask();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onTab, openCreateTask]);

  return null;
}
