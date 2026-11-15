import type { ReactNode, RefObject } from "react";
import type { Module } from "../../lib/types";
import {
  DEFAULT_FILTER,
  type FilterState,
  type GroupBy,
  type SortMode,
} from "../../lib/tasks";
import { cx } from "../../lib/cx";

function Chip({
  active,
  onClick,
  children,
  tone = "stone",
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  tone?: "stone" | "rose" | "lavender" | "amber" | "mint";
}) {
  const activeTone = {
    stone: "bg-stone-700 text-white",
    rose: "bg-rose-400 text-white",
    lavender: "bg-lavender-500 text-white",
    amber: "bg-amber-400 text-white",
    mint: "bg-mint-500 text-white",
  }[tone];
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        "rounded-lg px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors",
        active ? activeTone : "bg-cream-100 text-stone-500 hover:bg-cream-200",
      )}
    >
      {children}
    </button>
  );
}

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: "manual", label: "Manual" },
  { value: "dueDateAsc", label: "Soonest" },
  { value: "dueDateDesc", label: "Latest" },
];

const GROUP_OPTIONS: { value: GroupBy; label: string }[] = [
  { value: "category", label: "Category" },
  { value: "module", label: "Module" },
  { value: "date", label: "Date" },
  { value: "none", label: "Flat" },
];

export function TaskToolbar({
  filter,
  onChange,
  modules,
  search,
  onSearch,
  searchRef,
}: {
  filter: FilterState;
  onChange: (filter: FilterState) => void;
  modules: Module[];
  search: string;
  onSearch: (value: string) => void;
  searchRef?: RefObject<HTMLInputElement | null>;
}) {
  const update = (partial: Partial<FilterState>) =>
    onChange({ ...filter, ...partial });

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400">
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
            </svg>
          </span>
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Search tasks…"
            aria-label="Search tasks"
            className="w-full rounded-xl border border-cream-200 bg-white py-2 pl-8 pr-3 text-sm font-medium text-stone-700 placeholder-stone-300 focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-300"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-0.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
            Sort
          </span>
          {SORT_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              active={filter.sort === option.value}
              onClick={() => update({ sort: option.value })}
              tone="stone"
            >
              {option.label}
            </Chip>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-0.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
          Group
        </span>
        {GROUP_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            active={filter.groupBy === option.value}
            onClick={() => update({ groupBy: option.value })}
            tone="lavender"
          >
            {option.label}
          </Chip>
        ))}

        <span className="mx-1 text-stone-200">|</span>

        <Chip
          active={filter.onlyHighPriority}
          onClick={() => update({ onlyHighPriority: !filter.onlyHighPriority })}
          tone="rose"
        >
          Important
        </Chip>
        <Chip
          active={filter.onlyToday}
          onClick={() => update({ onlyToday: !filter.onlyToday })}
          tone="amber"
        >
          Due today
        </Chip>

        {modules.length > 0 && (
          <>
            <span className="mx-1 text-stone-200">|</span>
            <select
              aria-label="Filter by module"
              value={filter.moduleFilter}
              onChange={(event) => update({ moduleFilter: event.target.value })}
              className="rounded-lg border border-cream-200 bg-white px-2 py-1 text-[10px] font-bold text-stone-500 focus:outline-none focus:ring-2 focus:ring-rose-300"
            >
              <option value="all">All modules</option>
              {modules.map((module) => (
                <option key={module._id} value={module._id}>
                  {module.name}
                </option>
              ))}
            </select>
          </>
        )}

        {(filter.moduleFilter !== "all" ||
          filter.onlyHighPriority ||
          filter.onlyToday ||
          filter.sort !== DEFAULT_FILTER.sort ||
          filter.groupBy !== DEFAULT_FILTER.groupBy ||
          search.trim()) && (
          <button
            type="button"
            onClick={() => {
              onChange(DEFAULT_FILTER);
              onSearch("");
            }}
            className="rounded-lg px-2 py-1 text-[10px] font-bold text-stone-400 underline-offset-2 hover:text-stone-600 hover:underline"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
