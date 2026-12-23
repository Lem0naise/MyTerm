import { useEffect } from "react";
import { BrandMark, BrandWordmark } from "./Brand";
import { APP_NAME } from "../lib/brand";
import { getTabDocumentTitle, TAB_LABELS, type Tab } from "../lib/tabs";
import {
  AcademicCapIcon,
  CalendarIcon,
  HomeIcon,
  ListIcon,
  SettingsIcon,
  TimerIcon,
} from "./icons";

export type { Tab };

const TAB_ICONS = {
  combined: HomeIcon,
  today: CalendarIcon,
  todos: ListIcon,
  focus: TimerIcon,
  exams: AcademicCapIcon,
  settings: SettingsIcon,
};

const DESKTOP_TABS: { id: Tab; shortcut: string }[] = [
  { id: "combined", shortcut: "1" },
  { id: "today", shortcut: "2" },
  { id: "todos", shortcut: "3" },
  { id: "focus", shortcut: "4" },
  { id: "exams", shortcut: "5" },
  { id: "settings", shortcut: "6" },
];

const MOBILE_TABS: Tab[] = ["combined", "today", "todos", "focus", "settings"];

interface Props {
  activeTab: Tab;
  onTabChange: (tab: Tab) => void;
  onPrefetchTab?: (tab: Tab) => void;
  todoBadge?: number;
  hideBottomNav?: boolean;
}

export function Nav({
  activeTab,
  onTabChange,
  onPrefetchTab,
  todoBadge,
  hideBottomNav = false,
}: Props) {
  useEffect(() => {
    document.title = getTabDocumentTitle(activeTab);
  }, [activeTab]);

  const badge = (compact: boolean) =>
    todoBadge !== undefined && todoBadge > 0 ? (
      <span
        className={
          compact
            ? "absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-400 text-[10px] font-bold text-white"
            : "absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-400 text-[10px] font-bold text-white group-hover:static group-hover:ml-auto"
        }
      >
        {todoBadge > 9 ? "9+" : todoBadge}
      </span>
    ) : null;

  return (
    <>
      <header
        className={`flex flex-shrink-0 items-center border-b border-cream-200 bg-cream px-4 py-2.5 sm:hidden ${
          hideBottomNav ? "hidden" : ""
        }`}
      >
        <button
          type="button"
          onClick={() => onTabChange("combined")}
          title={APP_NAME}
          aria-label={`${APP_NAME} home`}
          className="flex items-center gap-2"
        >
          <BrandMark className="h-7 w-7" />
          <BrandWordmark className="text-xl" />
        </button>
      </header>

      <nav
        aria-label="Primary navigation"
        className="group fixed bottom-0 left-0 top-0 z-30 hidden w-14 flex-col gap-1 overflow-hidden border-r border-cream-200 bg-cream pt-4 transition-all duration-200 hover:w-52 focus-within:w-52 sm:flex"
      >
        <button
          type="button"
          onClick={() => onTabChange("combined")}
          title={APP_NAME}
          aria-label={`${APP_NAME} home`}
          className="mb-4 flex flex-shrink-0 items-center gap-2.5 px-3 text-left"
        >
          <BrandMark className="h-8 w-8 flex-shrink-0" />
          <span className="whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
            <BrandWordmark className="text-2xl" />
          </span>
        </button>

        {DESKTOP_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              onMouseEnter={() => onPrefetchTab?.(tab.id)}
              onFocus={() => onPrefetchTab?.(tab.id)}
              aria-current={active ? "page" : undefined}
              title={`${TAB_LABELS[tab.id]} (${tab.shortcut})`}
              className={`relative mx-2 flex flex-shrink-0 items-center gap-3 rounded-xl px-2 py-2.5 transition-all ${
                active
                  ? "bg-rose-50 text-rose-500"
                  : "text-stone-400 hover:bg-cream-100 hover:text-stone-600"
              }`}
            >
              <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">
                <Icon />
              </span>
              <span
                className={`whitespace-nowrap text-sm font-medium opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 ${
                  active ? "text-rose-500" : ""
                }`}
              >
                {TAB_LABELS[tab.id]}
              </span>
              {tab.id === "todos" && badge(false)}
            </button>
          );
        })}

        <div className="flex-1" />
      </nav>

      <nav
        aria-label="Primary navigation"
        className={`fixed bottom-0 left-0 right-0 z-30 border-t border-cream-200 bg-cream pb-[env(safe-area-inset-bottom)] sm:hidden ${
          hideBottomNav ? "hidden" : ""
        }`}
      >
        <div className="flex">
          {MOBILE_TABS.map((tabId) => {
            const Icon = TAB_ICONS[tabId];
            const active = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => onTabChange(tabId)}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-1 flex-col items-center gap-0.5 py-2.5 transition-colors ${
                  active ? "text-rose-500" : "text-stone-400"
                }`}
              >
                <div className="relative">
                  <Icon />
                  {tabId === "todos" && badge(true)}
                </div>
                <span className="text-[10px] font-medium">{TAB_LABELS[tabId]}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
