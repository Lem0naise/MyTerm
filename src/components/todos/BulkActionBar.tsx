import { useTodayLocal } from "../../hooks/useTodayLocal";
import { addDaysLocal } from "../../lib/date";
import { SNOOZE_PRESETS } from "../../lib/tasks";
import type { BulkTodoEdit, Category } from "../../lib/types";
import { Button } from "../ui/Button";

const CATEGORY_ACTIONS: { value: Category; label: string }[] = [
  { value: "project", label: "Project" },
  { value: "other", label: "Task" },
  { value: "lecture_catchup", label: "Catch-up" },
];

export function BulkActionBar({
  selectedCount,
  bulkDate,
  onBulkDateChange,
  onApply,
  onDelete,
  onExit,
}: {
  selectedCount: number;
  bulkDate: string;
  onBulkDateChange: (value: string) => void;
  onApply: (fields: Omit<BulkTodoEdit, "id">) => void;
  onDelete: () => void;
  onExit: () => void;
}) {
  const today = useTodayLocal();
  if (selectedCount === 0) return null;

  return (
    <div
      role="region"
      aria-label="Bulk task actions"
      className="fixed bottom-20 left-1/2 z-50 w-[min(58rem,calc(100%-1.5rem))] -translate-x-1/2 sm:bottom-6"
    >
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-cream-200 bg-white p-3 shadow-xl">
        <span className="mr-1 text-xs font-bold text-stone-600">
          {selectedCount} selected
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
            Due
          </span>
          <input
            type="date"
            value={bulkDate}
            onChange={(event) => onBulkDateChange(event.target.value)}
            aria-label="Bulk due date"
            className="rounded-lg border border-cream-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-300"
          />
          <Button
            size="sm"
            variant="primary"
            onClick={() => bulkDate && onApply({ dueDate: bulkDate })}
            disabled={!bulkDate}
          >
            Set due
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onApply({ dueDate: null })}
          >
            Clear
          </Button>
        </div>

        <span className="text-stone-200" aria-hidden="true">|</span>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
            Snooze
          </span>
          {SNOOZE_PRESETS.map((preset) => (
            <Button
              key={preset.label}
              size="sm"
              variant="secondary"
              onClick={() =>
                onApply({
                  snoozedUntil: addDaysLocal(today, preset.days),
                  focusDate: null,
                })
              }
            >
              {preset.label}
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => onApply({ snoozedUntil: null })}>
            Unsnooze
          </Button>
        </div>

        <span className="text-stone-200" aria-hidden="true">|</span>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
            Priority
          </span>
          <Button size="sm" variant="secondary" onClick={() => onApply({ highPriority: true })}>
            Important
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onApply({ highPriority: false })}>
            Normal
          </Button>
        </div>

        <span className="text-stone-200" aria-hidden="true">|</span>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
            Type
          </span>
          {CATEGORY_ACTIONS.map((category) => (
            <Button
              key={category.value}
              size="sm"
              variant="secondary"
              onClick={() => onApply({ category: category.value })}
            >
              {category.label}
            </Button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={onExit}>
            Done
          </Button>
          <Button size="sm" variant="danger" onClick={onDelete}>
            Delete
          </Button>
        </div>
      </div>
    </div>
  );
}
