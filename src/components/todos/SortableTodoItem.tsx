import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { TodoItem } from "./TodoItem";
import type { Todo } from "../../lib/types";

export function SortableTodoItem(
  props: {
    todo: Todo;
    onOpen: () => void;
    onToggleDone: () => void;
    onEdit?: () => void;
    onDelete?: () => void;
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
  const { sortable = true, ...itemProps } = props;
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
          sortable && !props.todo.completed && !props.isCatchup && !props.selectable
            ? { ...attributes, ...listeners }
            : undefined
        }
      />
    </div>
  );
}
