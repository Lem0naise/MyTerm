import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { AggregatedSpent } from "../../lib/tasks";
import type { Todo } from "../../lib/types";
import { TodoItem } from "./TodoItem";

export function SortableTodoItem(
  props: {
    todo: Todo;
    spent?: AggregatedSpent;
    onOpen: () => void;
    onToggleDone: () => void;
    onEdit?: () => void;
    onDelete?: () => void;
    dragHandleProps?: Record<string, unknown>;
    isCatchup?: boolean;
    isFocus?: boolean;
    onToggleFocus?: () => void;
    onSnooze?: (until?: string) => void;
    onStartPomo?: () => void;
    selectable?: boolean;
    selected?: boolean;
    onSelect?: () => void;
    sortable?: boolean;
  },
) {
  const { sortable = true, dragHandleProps: externalDragHandleProps, ...itemProps } = props;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: props.todo._id,
    disabled:
      !sortable ||
      props.todo.completed ||
      props.isCatchup ||
      props.selectable,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : "auto",
    opacity: isDragging ? 0.7 : 1,
  };

  return (
    <div ref={setNodeRef} style={style}>
      <TodoItem
        {...itemProps}
        dragHandleProps={
          externalDragHandleProps ??
          (sortable && !props.todo.completed && !props.isCatchup && !props.selectable
            ? { ...attributes, ...listeners }
            : undefined)
        }
      />
    </div>
  );
}
