import { SortableTodoItem } from "./SortableTodoItem";
import type { Todo } from "../../lib/types";
import { effectiveCategory } from "../../lib/tasks";
import { CaretIcon } from "../icons";

export function CompletedSection({
  items,
  showCompleted,
  onToggleShow,
  onOpen,
  onToggleDone,
}: {
  items: Todo[];
  showCompleted: boolean;
  onToggleShow: () => void;
  onOpen: (todo: Todo) => void;
  onToggleDone: (todo: Todo) => void;
}) {
  if (items.length === 0) return null;

  return (
    <div className="border-t border-cream-200 pt-3">
      <button
        type="button"
        onClick={onToggleShow}
        aria-expanded={showCompleted}
        className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-400 transition-colors hover:text-stone-600"
      >
        <CaretIcon open={showCompleted} />
        {items.length} completed
      </button>
      {showCompleted && (
        <div className="mt-2 space-y-1 opacity-60">
          {items.map((todo) => (
            <SortableTodoItem
              key={todo._id}
              todo={todo}
              sortable={false}
              onOpen={() => onOpen(todo)}
              onToggleDone={() => onToggleDone(todo)}
              isCatchup={effectiveCategory(todo) === "lecture_catchup"}
            />
          ))}
        </div>
      )}
    </div>
  );
}
