import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useTaskSpent } from "../../data/usePomoSessions";
import { useTodos } from "../../data/useTodos";
import { getTodayLocal } from "../../lib/date";
import { isFocusToday } from "../../lib/tasks";
import type { LinkedTodo, SubTask, Todo } from "../../lib/types";
import type { StartableTask } from "../pomo/startForTask";
import { TaskFocusModal } from "../todos/TaskFocusModal";
import { TodoModal, type TodoFormValues } from "../todos/TodoModal";
import { useConfirm } from "../ui/confirmContext";
import { TaskModalsContext } from "./taskModalsContext";

type EditorState =
  | { mode: "create" }
  | { mode: "edit"; todo: LinkedTodo }
  | null;

/**
 * One host for the task editor and focus sheet, shared by every view. Keeping a
 * single modal instance avoids the previous three copies of create/edit wiring.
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
  const { todos, actions } = useTodos({ includeCompleted: true });
  const spentByTask = useTaskSpent(todos);
  const confirm = useConfirm();
  const today = getTodayLocal();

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

  const focusTodo = focusId
    ? (todos?.find((todo) => todo._id === focusId) ?? null)
    : null;

  const submitTodo = async (values: TodoFormValues) => {
    const isProject = values.category === "project";
    if (editor?.mode === "edit") {
      await actions.update(editor.todo._id, {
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
      return;
    }
    await actions.create({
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
    setFocusId(null);
  };

  const handleStartPomo = (todo: Todo) => {
    onStartPomo?.({
      _id: todo._id,
      title: todo.title,
      moduleName: todo.moduleName,
    });
    setFocusId(null);
  };

  return (
    <TaskModalsContext.Provider value={api}>
      {children}

      {editor && (
        <TodoModal
          key={editor.mode === "edit" ? editor.todo._id : "new"}
          initial={editor.mode === "edit" ? editor.todo : undefined}
          onClose={() => setEditor(null)}
          onSubmit={submitTodo}
        />
      )}

      {focusTodo && (
        <TaskFocusModal
          todo={focusTodo}
          today={today}
          spent={spentByTask.get(focusTodo._id)}
          onClose={() => setFocusId(null)}
          onToggleDone={() => {
            const wasCompleted = focusTodo.completed;
            void actions.complete(focusTodo._id, !focusTodo.completed);
            if (!wasCompleted) setFocusId(null);
          }}
          onEdit={() => {
            setFocusId(null);
            openEditTask(focusTodo);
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
      )}
    </TaskModalsContext.Provider>
  );
}
