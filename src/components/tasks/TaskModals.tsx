import { lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from "react";
import { useTaskSpent } from "../../data/usePomoSessions";
import { useTodos } from "../../data/useTodos";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import { isFocusToday } from "../../lib/tasks";
import type { LinkedTodo, SubTask, Todo } from "../../lib/types";
import type { StartableTask } from "../pomo/startForTask";
import type { TodoFormValues } from "../todos/TodoModal";
import { useConfirm } from "../ui/confirmContext";
import { TaskModalsContext } from "./taskModalsContext";

const TodoModal = lazy(() =>
  import("../todos/TodoModal").then((m) => ({ default: m.TodoModal })),
);
const TaskFocusModal = lazy(() =>
  import("../todos/TaskFocusModal").then((m) => ({ default: m.TaskFocusModal })),
);

type EditorState =
  | { mode: "create" }
  | { mode: "edit"; todo: LinkedTodo }
  | null;

function TaskEditorHost({
  editor,
  onClose,
}: {
  editor: NonNullable<EditorState>;
  onClose: () => void;
}) {
  const { actions } = useTodos({ includeCompleted: false });

  const submitTodo = async (values: TodoFormValues): Promise<boolean> => {
    const isProject = values.category === "project";
    if (editor.mode === "edit") {
      return actions.update(editor.todo._id, {
        title: values.title,
        description: values.description,
        dueDate: values.dueDate,
        highPriority: values.highPriority,
        category: values.category,
        estimateMinutes: values.estimateMinutes,
        linkedEventId: values.linkedEventId,
        moduleId: values.moduleId,
        subTasks: isProject ? values.subTasks : [],
        manualProgress: isProject ? values.manualProgress : undefined,
      });
    }
    return actions.create({
      title: values.title,
      description: values.description ?? undefined,
      dueDate: values.dueDate ?? undefined,
      highPriority: values.highPriority,
      category: values.category,
      estimateMinutes: values.estimateMinutes ?? undefined,
      linkedEventId: values.linkedEventId ?? undefined,
      moduleId: values.moduleId ?? undefined,
      subTasks: isProject ? values.subTasks : undefined,
      manualProgress: isProject ? values.manualProgress : undefined,
    });
  };

  return (
    <Suspense fallback={null}>
      <TodoModal
        key={editor.mode === "edit" ? editor.todo._id : "new"}
        initial={editor.mode === "edit" ? editor.todo : undefined}
        onClose={onClose}
        onSubmit={submitTodo}
      />
    </Suspense>
  );
}

function TaskFocusHost({
  focusId,
  onClose,
  onEdit,
  onStartPomo,
}: {
  focusId: string;
  onClose: () => void;
  onEdit: (todo: LinkedTodo) => void;
  onStartPomo?: (task: StartableTask) => void;
}) {
  const { todos, actions } = useTodos({ includeCompleted: true });
  const spentByTask = useTaskSpent(todos);
  const confirm = useConfirm();
  const today = useTodayLocal();

  const focusTodo = todos?.find((todo) => todo._id === focusId) ?? null;
  if (!focusTodo) return null;

  const toggleSubTask = (todo: Todo, subTaskId: string) => {
    if (!todo.subTasks) return;
    const next: SubTask[] = todo.subTasks.map((subTask) =>
      subTask.id === subTaskId
        ? { ...subTask, done: !subTask.done }
        : subTask,
    );
    void actions.updateSubTasks(todo._id, next);
  };

  const deleteTodo = async (todo: Todo) => {
    const ok = await confirm({
      title: "Delete task?",
      message: `"${todo.title}" will be removed. A linked lecture will be marked as skipped.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    await actions.remove(todo._id);
    onClose();
  };

  const handleStartPomo = (todo: Todo) => {
    onStartPomo?.({
      _id: todo._id,
      title: todo.title,
      moduleName: todo.moduleName,
    });
    onClose();
  };

  return (
    <Suspense fallback={null}>
      <TaskFocusModal
        todo={focusTodo}
        today={today}
        spent={spentByTask.get(focusTodo._id)}
        onClose={onClose}
        onToggleDone={() => {
          const wasCompleted = focusTodo.completed;
          void actions.complete(focusTodo._id, !focusTodo.completed);
          if (!wasCompleted) onClose();
        }}
        onEdit={() => {
          onClose();
          onEdit(focusTodo);
        }}
        onDelete={() => {
          void deleteTodo(focusTodo);
        }}
        onToggleFocus={() =>
          void actions.setFocus(
            focusTodo._id,
            isFocusToday(focusTodo, today) ? undefined : today,
          )
        }
        onSnooze={(until) => void actions.snooze(focusTodo._id, until)}
        onSubTaskToggle={(subTaskId) => toggleSubTask(focusTodo, subTaskId)}
        onProgressChange={(value) =>
          void actions.updateProgress(focusTodo._id, value)
        }
        onEstimateChange={(minutes) =>
          void actions.setEstimate(focusTodo._id, minutes)
        }
        onStartPomo={
          onStartPomo ? () => handleStartPomo(focusTodo) : undefined
        }
      />
    </Suspense>
  );
}

/**
 * One host for the task editor and focus sheet, shared by every view. Keeping a
 * single modal instance avoids the previous three copies of create/edit wiring,
 * and mounting the modal hosts lazily avoids subscribing to all completed tasks
 * and focus sessions at the app root when no modal is open.
 */
export function TaskModalsProvider({
  children,
  onStartPomo,
}: {
  children: ReactNode;
  onStartPomo?: (task: StartableTask) => void;
}) {
  const [editor, setEditor] = useState<EditorState>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  const openCreateTask = useCallback(() => setEditor({ mode: "create" }), []);
  const openEditTask = useCallback(
    (todo: LinkedTodo) => setEditor({ mode: "edit", todo }),
    [],
  );
  const openTaskFocus = useCallback((todo: Todo) => setFocusId(todo._id), []);

  const api = useMemo(
    () => ({ openCreateTask, openEditTask, openTaskFocus }),
    [openCreateTask, openEditTask, openTaskFocus],
  );

  return (
    <TaskModalsContext.Provider value={api}>
      {children}

      {editor && (
        <TaskEditorHost editor={editor} onClose={() => setEditor(null)} />
      )}

      {focusId && (
        <TaskFocusHost
          focusId={focusId}
          onClose={() => setFocusId(null)}
          onEdit={openEditTask}
          onStartPomo={onStartPomo}
        />
      )}
    </TaskModalsContext.Provider>
  );
}
