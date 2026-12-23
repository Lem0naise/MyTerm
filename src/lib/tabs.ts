import { APP_NAME } from "./brand";

export type Tab = "combined" | "today" | "todos" | "focus" | "exams" | "settings";

export const TAB_LABELS: Record<Tab, string> = {
  combined: "Home",
  today: "Schedule",
  todos: "Tasks",
  focus: "Focus",
  exams: "Exams",
  settings: "Settings",
};

export function getTabDocumentTitle(activeTab: Tab): string {
  return activeTab === "combined"
    ? APP_NAME
    : `${TAB_LABELS[activeTab]} · ${APP_NAME}`;
}
