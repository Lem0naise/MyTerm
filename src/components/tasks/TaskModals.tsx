import { lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from "react";
import { aggregateSpent } from "../../../convex/lib/planning";
import { usePlanning } from "../../data/usePlanning";
import { usePomoSessions } from "../../data/usePomoSessions";
import { useTodos } from "../../data/useTodos";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import { aggregateTaskSpent } from "../../lib/pomo";
import { isFocusToday, isSubTaskInMyDay } from "../../lib/tasks";
import type { LinkedTodo, SubTask, SubTaskLink, Todo } from "../../lib/types";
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
  | { mode: "create"; defaults?: Partial<LinkedTodo> }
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
        examId: values.examId,
        // Never wipe steps when switching a task's category away from project.
        subTasks: values.subTasks,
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
      examId: values.examId ?? undefined,
      subTasks: values.subTasks.length > 0 ? values.subTasks : undefined,
      manualProgress: isProject ? values.manualProgress : undefined,
    });
  };

  return (
    <Suspense fallback={null}>
      <TodoModal
        key={editor.mode === "edit" ? editor.todo._id : "new"}
        initial={editor.mode === "edit" ? editor.todo : undefined}
        defaults={editor.mode === "create" ? editor.defaults : undefined}
        onClose={onClose}
        onSubmit={submitTodo}
      />
    </Suspense>
  );
}

function genSubTaskId(): string {
  return Math.random().toString(36).slice(2, 10);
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
  const { sessions, updateSession } = usePomoSessions();
  const { planning } = usePlanning();
  const confirm = useConfirm();
  const today = useTodayLocal();

  const spentByTask = useMemo(
    () => aggregateTaskSpent(todos, sessions),
    [todos, sessions],
  );
  const aggregatedSpent = useMemo(() => aggregateSpent(sessions), [sessions]);

  const focusTodo = todos?.find((todo) => todo._id === focusId) ?? null;
  if (!focusTodo) return null;

  const toggleSubTask = (todo: Todo, subTaskId: string) => {
    const existing = todo.subTasks?.find((s) => s.id === subTaskId);
    if (!existing) return;
    void actions.patchSubTask(todo._id, subTaskId, { done: !existing.done });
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

  const handleStartSubTaskPomo = (todo: Todo, subTask: SubTask) => {
    onStartPomo?.({
      _id: todo._id,
      title: todo.title,
      moduleName: todo.moduleName,
      subTaskId: subTask.id,
      subTaskName: subTask.title,
    });
    onClose();
  };

  const handleAddSubTask = (
    title: string,
    estimateMinutes?: number,
    plannedDate?: string,
    links?: SubTaskLink[],
  ) => {
    const next: SubTask[] = [
      ...(focusTodo.subTasks ?? []),
      {
        id: genSubTaskId(),
        title: title.trim(),
        done: false,
        estimateMinutes:
          estimateMinutes && estimateMinutes > 0
            ? Math.round(estimateMinutes)
            : undefined,
        plannedDate: plannedDate || undefined,
        links: links && links.length > 0 ? links : undefined,
      },
    ];
    void actions.updateSubTasks(focusTodo._id, next);
  };

  const handleToggleSubTaskFocus = (subTask: SubTask) => {
    const inMyDay = isSubTaskInMyDay(
      focusTodo,
      subTask,
      today,
      planning.autoFillPlannedToMyDay,
    );
    void actions.setFocus(focusTodo._id, inMyDay ? undefined : today, {
      subTaskId: subTask.id,
      dismissDate: today,
    });
  };

  return (
    <Suspense fallback={null}>
      <TaskFocusModal
        todo={focusTodo}
        today={today}
        spent={spentByTask.get(focusTodo._id)}
        aggregatedSpent={aggregatedSpent}
        autoFillPlanned={planning.autoFillPlannedToMyDay}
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
        onPatchSubTask={(subTaskId, patch) =>
          void actions.patchSubTask(focusTodo._id, subTaskId, patch)
        }
        onToggleSubTaskFocus={handleToggleSubTaskFocus}
        onAddSubTask={handleAddSubTask}
        onReorderSubTasks={(nextSubTasks) =>
          void actions.updateSubTasks(focusTodo._id, nextSubTasks)
        }
        onUpdateSession={updateSession}
        onProgressChange={(value) =>
          void actions.updateProgress(focusTodo._id, value)
        }
        onEstimateChange={(minutes) =>
          void actions.setEstimate(focusTodo._id, minutes)
        }
        onStartPomo={
          onStartPomo ? () => handleStartPomo(focusTodo) : undefined
        }
        onStartSubTaskPomo={
          onStartPomo
            ? (subTask) => handleStartSubTaskPomo(focusTodo, subTask)
            : undefined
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

  const openCreateTask = useCallback(
    (defaults?: Partial<LinkedTodo>) =>
      setEditor({ mode: "create", defaults }),
    [],
  );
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
