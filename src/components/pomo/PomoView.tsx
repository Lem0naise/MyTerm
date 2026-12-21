import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import {
  getTimerInstance,
  startTimer,
  startStopwatch,
  stopTimer,
  clearTimer,
  persist,
  consumeCycleCompleted,
  useLastSavedSession,
  useTimerTick,
} from "./timerState";
import { unlockAudio } from "./sound";
import type { TimerPhase } from "./PomoTimer";
import type {
  PomoSession,
  PomoSettings,
  CycleBlock,
  AddSessionFn,
} from "../../lib/pomo";
import { usePlanning } from "../../data/usePlanning";
import { useAggregatedSpent, usePomoSessions } from "../../data/usePomoSessions";
import { useTodos } from "../../data/useTodos";
import { useModules } from "../../data/useModules";
import { usePreferences } from "../../data/preferencesStore";
import { useDailyGoal } from "../../data/useDailyGoal";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import { useToast } from "../../data/toastContext";
import { getTodayLocal } from "../../lib/date";
import { selectMyDayEntries, subTaskSpentKey } from "../../lib/tasks";
import type { Todo } from "../../lib/types";
import { FloatingPomo } from "./FloatingPomo";
import { MyDayTaskPicker } from "./MyDayPanel";
import { SessionWrapUpCard } from "./SessionWrapUpCard";
import { TaskDragChip } from "./TaskChip";
import { CyclePalette } from "./CyclePalette";
import {
  addBreakToCycle,
  addTaskToCycle,
  createEmptyCycle,
  isBlankWorkBlock,
  undoLastBlock,
} from "../../lib/cycle";
import {
  assignedSlotLabels,
  myDaySlotKey,
  taskDndCollision,
  type MyDayTask,
} from "./myDay";
import { DenseTimerView, TimerDial } from "./TimerDisplay";
import { usePomoDensity, type PomoDensity } from "./usePomoDensity";
import { saveWorkMinutes } from "./sessionSave";
import { MenuView } from "./MenuView";
import { CompleteView } from "./CompleteView";
import { StopwatchBeginView } from "./StopwatchBeginView";
import { LogView } from "./LogView";
import { SummaryView } from "./SummaryView";

type PomoView = "menu" | "begin" | "timer" | "complete" | "log" | "summary";

function formatTime(date: Date) {
  const h = date.getHours();
  const m = date.getMinutes();
  const ampm = h >= 12 ? "PM" : "AM";
  const dh = h % 12 || 12;
  return `${dh}:${String(m).padStart(2, "0")} ${ampm}`;
}

/** "Module — Task", or "Parent → Subtask" when targeting a step. */
function formatTaskLabel(
  topic: string,
  taskName: string,
  subTaskName?: string,
): string {
  if (subTaskName) {
    return taskName ? `${taskName} → ${subTaskName}` : subTaskName;
  }
  if (taskName && topic && topic !== taskName) {
    return `${topic} — ${taskName}`;
  }
  return taskName || topic;
}

function genBlockId() {
  return Date.now() + Math.floor(Math.random() * 1000000);
}

export function PomoView({
  onGoToTodos,
  onImmersiveChange,
}: {
  onGoToTodos?: () => void;
  onImmersiveChange?: (immersive: boolean) => void;
}) {
  const pomoTick = useTimerTick();
  const [view, setView] = useState<PomoView>(() => {
    const timer = getTimerInstance();
    return timer?.isRunning ? "timer" : "menu";
  });
  const [pomoMode, setPomoMode] = useState<"timer" | "stopwatch">(() => {
    const timer = getTimerInstance();
    return timer?.mode === "stopwatch" ? "stopwatch" : "timer";
  });
  const prefs = usePreferences();
  const settings = prefs.pomo;
  const today = useTodayLocal();
  const { goal, setGoal } = useDailyGoal(today);

  const density = usePomoDensity();
  const denseTimer = view === "timer" && density !== "full";
  const immersive = view === "timer" && density === "micro";

  const { sessions, addSession, removeSession, clearAll } = usePomoSessions();
  const spent = useAggregatedSpent();
  const { planning } = usePlanning();
  const { todos, loading: todosLoading } = useTodos({ includeCompleted: false });
  const modules = useModules();
  const myDayTasks = useMemo<MyDayTask[]>(() => {
    const entries = selectMyDayEntries(
      todos ?? [],
      today,
      planning.autoFillPlannedToMyDay,
    );
    return entries.map((entry) => {
      if (entry.kind === "subtask") {
        return {
          _id: entry.taskId,
          title: entry.todo.title,
          moduleName: entry.todo.moduleName,
          subTaskId: entry.subTaskId,
          subTaskName: entry.subTask.title,
          key: entry.key,
          estimateMinutes: entry.subTask.estimateMinutes,
          spentMinutes:
            spent.bySubTask.get(subTaskSpentKey(entry.taskId, entry.subTaskId))
              ?.minutes ?? 0,
          autoFilled: entry.autoFilled,
        };
      }
      return {
        _id: entry.taskId,
        title: entry.todo.title,
        moduleName: entry.todo.moduleName,
        key: entry.key,
        estimateMinutes: entry.todo.estimateMinutes,
        spentMinutes: spent.byTask.get(entry.taskId)?.minutes ?? 0,
      };
    });
  }, [todos, today, planning.autoFillPlannedToMyDay, spent]);
  const { push } = useToast();

  const showToast = useCallback(
    (message: string, type: "success" | "error" = "success") => {
      push(message, type);
    },
    [push],
  );

  useEffect(() => {
    onImmersiveChange?.(immersive);
  }, [immersive, onImmersiveChange]);

  // Restore the app chrome if the Focus tab unmounts while immersive.
  useEffect(() => {
    return () => onImmersiveChange?.(false);
  }, [onImmersiveChange]);

  const timer = getTimerInstance();
  const rootClass = denseTimer
    ? `mx-auto flex min-h-full w-full flex-col overflow-x-hidden ${
        density === "micro" ? "p-1 pb-2" : "p-2 pb-4"
      }`
    : `p-3 mx-auto pb-24 ${
        view === "begin" || view === "timer" ? "max-w-5xl" : "max-w-2xl"
      }`;

  return (
    <div className={rootClass}>
      {!denseTimer && (
        <h2 className="mb-6 font-hand text-4xl font-bold leading-tight text-stone-700">
          focus
        </h2>
      )}

      {view === "menu" && (
        <MenuView
          key={today}
          sessions={sessions}
          today={today}
          goal={goal}
          onSetGoal={setGoal}
          pomoMode={pomoMode}
          onModeChange={setPomoMode}
          hasActiveTimer={!!timer?.isRunning}
          onResume={() => {
            if (timer?.isRunning) setPomoMode(timer.mode);
            setView("timer");
          }}
          onBegin={() => setView("begin")}
          onLog={() => setView("log")}
          onSummary={() => setView("summary")}
        />
      )}
      {view === "begin" && pomoMode === "timer" && (
        <BeginView
          settings={settings}
          todos={todos ?? []}
          modules={modules}
          myDayTasks={myDayTasks}
          myDayLoading={todosLoading}
          onGoToTodos={onGoToTodos}
          onStart={(blocks) => {
            startTimer(blocks);
            setView("timer");
          }}
          onCancel={() => setView("menu")}
        />
      )}
      {view === "begin" && pomoMode === "stopwatch" && (
        <StopwatchBeginView
          myDayTasks={myDayTasks}
          myDayLoading={todosLoading}
          onGoToTodos={onGoToTodos}
          onStart={(topic, taskName, taskId, subTaskId, subTaskName) => {
            startStopwatch(topic, taskName, taskId, subTaskId, subTaskName);
            setView("timer");
          }}
          onCancel={() => setView("menu")}
        />
      )}
      {view === "timer" && (timer?.isRunning ? timer.mode : pomoMode) === "timer" && (
        <TimerView
          density={density}
          pomoTick={pomoTick}
          addSession={addSession}
          settings={settings}
          sessions={sessions}
          todos={todos ?? []}
          modules={modules}
          myDayTasks={myDayTasks}
          myDayLoading={todosLoading}
          onGoToTodos={onGoToTodos}
          onComplete={() => setView("complete")}
          onEnd={() => setView("menu")}
          onNavToStats={() => setView("summary")}
          onNavToLog={() => setView("log")}
          onNavToMenu={() => setView("menu")}
          showToast={showToast}
        />
      )}
      {view === "timer" && (timer?.isRunning ? timer.mode : pomoMode) === "stopwatch" && (
        <StopwatchView
          density={density}
          pomoTick={pomoTick}
          addSession={addSession}
          myDayTasks={myDayTasks}
          myDayLoading={todosLoading}
          onGoToTodos={onGoToTodos}
          onEnd={() => setView("menu")}
          showToast={showToast}
        />
      )}
      {view === "complete" && (
        <CompleteView
          onRestart={() => setView("begin")}
          onMenu={() => setView("menu")}
        />
      )}
      {view === "log" && (
        <LogView
          todos={todos ?? []}
          modules={modules}
          addSession={addSession}
          onDone={() => setView("menu")}
          onCancel={() => setView("menu")}
        />
      )}
      {view === "summary" && (
        <SummaryView
          sessions={sessions}
          onBack={() => setView("menu")}
          removeSession={removeSession}
          clearAll={clearAll}
        />
      )}

      {view !== "timer" && timer?.isRunning && (
        <FloatingPomo
          timer={timer}
          tick={pomoTick}
          onNavigate={() => {
            if (timer?.isRunning) setPomoMode(timer.mode);
            setView("timer");
          }}
        />
      )}
    </div>
  );
}

/* ── Begin View ── */
function BeginView({
  settings,
  todos,
  modules,
  myDayTasks,
  myDayLoading,
  onGoToTodos,
  onStart,
  onCancel,
}: {
  settings: PomoSettings;
  todos: Todo[];
  modules: { _id: string; name: string }[];
  myDayTasks: MyDayTask[];
  myDayLoading: boolean;
  onGoToTodos?: () => void;
  onStart: (blocks: CycleBlock[]) => void;
  onCancel: () => void;
}) {
  const [cycleBlocks, setCycleBlocks] = useState<CycleBlock[]>(() =>
    createEmptyCycle(settings.work, genBlockId()),
  );
  const [customBlockId, setCustomBlockId] = useState<number | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  // Ignore the click that follows a drag, so dropping a task doesn't also add it.
  const suppressTapUntilRef = useRef(0);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const myDayByKey = new Map(
    myDayTasks.map((task) => [task.key ?? task._id, task]),
  );
  const assignedLabels = assignedSlotLabels(cycleBlocks);

  const addBlock = (type: CycleBlock["type"]) => {
    const dur = type === "work" ? settings.work : type === "short-break" ? settings.shortBreak : settings.longBreak;
    setCycleBlocks((prev) => [...prev, { type, duration: dur, id: genBlockId() }]);
  };

  const removeBlock = (id: number) => {
    setCycleBlocks((prev) => prev.filter((b) => b.id !== id));
    if (customBlockId === id) setCustomBlockId(null);
  };

  const updateBlockDuration = (id: number, dur: number) => {
    setCycleBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, duration: dur } : b)));
  };

  const moveBlock = (id: number, dir: -1 | 1) => {
    setCycleBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === id);
      if (idx === -1) return prev;
      const newIdx = idx + dir;
      if (newIdx < 0 || newIdx >= prev.length) return prev;
      const arr = [...prev];
      [arr[idx], arr[newIdx]] = [arr[newIdx], arr[idx]];
      return arr;
    });
  };

  const assignTaskToBlock = (blockId: number, task: MyDayTask) => {
    setCycleBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId && b.type === "work"
          ? {
              ...b,
              taskId: task._id,
              taskTopic: task.moduleName || task.title,
              taskName: task.title,
              subTaskId: task.subTaskId,
              subTaskName: task.subTaskName,
            }
          : b,
      ),
    );
    setActiveTaskId(null);
    setCustomBlockId(null);
  };

  const clearBlockTask = (blockId: number) => {
    setCycleBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId
          ? {
              ...b,
              taskId: undefined,
              taskTopic: undefined,
              taskName: undefined,
              subTaskId: undefined,
              subTaskName: undefined,
            }
          : b,
      ),
    );
  };

  const updateCustomLabel = (blockId: number, topic: string, name: string) => {
    setCycleBlocks((prev) =>
      prev.map((b) =>
        b.id === blockId
          ? {
              ...b,
              taskId: undefined,
              subTaskId: undefined,
              subTaskName: undefined,
              taskTopic: topic || undefined,
              taskName: name || undefined,
            }
          : b,
      ),
    );
  };

  const addTask = (taskKey: string) => {
    if (Date.now() < suppressTapUntilRef.current) return;
    const task = myDayByKey.get(taskKey);
    if (!task) return;
    setCycleBlocks((prev) =>
      addTaskToCycle(prev, task, settings.work, genBlockId()),
    );
    setCustomBlockId(null);
  };

  const addBreak = (type: "short-break" | "long-break") => {
    const duration =
      type === "short-break" ? settings.shortBreak : settings.longBreak;
    setCycleBlocks((prev) =>
      addBreakToCycle(prev, type, duration, genBlockId()),
    );
    setCustomBlockId(null);
  };

  const undo = () => {
    setCycleBlocks((prev) => undoLastBlock(prev, settings.work, genBlockId()));
    setCustomBlockId(null);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const taskKey =
      (event.active.data.current?.taskKey as string | undefined) ??
      (event.active.data.current?.taskId as string | undefined);
    if (typeof taskKey === "string") setActiveTaskId(taskKey);
    suppressTapUntilRef.current = Date.now() + 500;
  };

  const handleDragEnd = (event: DragEndEvent) => {
    suppressTapUntilRef.current = Date.now() + 500;
    setActiveTaskId(null);
    const taskKey =
      (event.active.data.current?.taskKey as string | undefined) ??
      (event.active.data.current?.taskId as string | undefined);
    const data = event.over?.data.current as
      | { type?: string; blockId?: number }
      | undefined;
    if (
      typeof taskKey !== "string" ||
      data?.type !== "work-block" ||
      typeof data.blockId !== "number"
    ) {
      return;
    }
    const task = myDayByKey.get(taskKey);
    if (!task) return;
    assignTaskToBlock(data.blockId, task);
  };

  const handleBlockClick = (block: CycleBlock) => {
    setCustomBlockId((prev) => (prev === block.id ? null : block.id));
  };

  const subjectOptions = [...new Set([
    ...modules.map((m) => m.name),
    ...todos.flatMap((t) => (t.moduleName ? [t.moduleName] : [])),
    ...cycleBlocks.flatMap((b) => (b.taskTopic ? [b.taskTopic] : [])),
  ])].sort();

  const { scheduleTimes, totalMinutes } = useMemo(() => {
    const times: { block: CycleBlock; start: Date; end: Date }[] = [];
    let t = new Date().getTime();
    for (const b of cycleBlocks) {
      const start = t;
      t += b.duration * 60 * 1000;
      times.push({ block: b, start: new Date(start), end: new Date(t) });
    }
    return { scheduleTimes: times, totalMinutes: cycleBlocks.reduce((s, b) => s + b.duration, 0) };
  }, [cycleBlocks]);

  const workCount = cycleBlocks.filter((b) => b.type === "work").length;
  const breakCount = cycleBlocks.filter((b) => b.type !== "work").length;
  const canStart = workCount > 0;
  // Undo only has something to remove once a real block exists; the lone blank
  // work placeholder is the starting state, not an action.
  const canUndo =
    cycleBlocks.length > 1 ||
    (cycleBlocks.length === 1 && !isBlankWorkBlock(cycleBlocks[0]));
  const activeTask = activeTaskId ? myDayByKey.get(activeTaskId) : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={taskDndCollision}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveTaskId(null)}
    >
      <h3 className="mb-3 text-lg font-bold font-hand text-3xl text-stone-600">
        Start a focus cycle
      </h3>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] items-start">
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-cream-200 p-5 text-center space-y-3">
            <p className="text-sm text-stone-500">
              {workCount} work · {breakCount} break
              {totalMinutes ? ` · ${totalMinutes}m` : ""}
            </p>
            <button
              onClick={() => onStart(cycleBlocks)}
              disabled={!canStart}
              className="w-full py-3 bg-rose-400 hover:bg-rose-500 disabled:bg-stone-200 disabled:hover:bg-stone-200 disabled:cursor-not-allowed text-white font-bold rounded-xl text-sm transition-colors shadow-sm"
            >
              Start Cycle
            </button>
            <button
              onClick={onCancel}
              className="text-xs font-bold text-stone-400 hover:text-stone-600"
            >
              Cancel
            </button>
          </div>

          <div className="bg-white rounded-xl border border-cream-200 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 mb-1">
              <p className="text-xs font-bold text-stone-400 uppercase tracking-wider">Blocks</p>
              <div className="flex items-center gap-2">
                <button
                  onClick={undo}
                  disabled={!canUndo}
                  className="text-[10px] font-bold text-stone-400 hover:text-stone-600 uppercase disabled:opacity-30"
                >
                  Undo last
                </button>
                <button
                  onClick={() => {
                    setCustomBlockId(null);
                    setCycleBlocks([
                      { type: "work", duration: settings.work, id: genBlockId() },
                      { type: "short-break", duration: settings.shortBreak, id: genBlockId() },
                      { type: "work", duration: settings.work, id: genBlockId() },
                      { type: "long-break", duration: settings.longBreak, id: genBlockId() },
                    ]);
                  }}
                  className="text-[10px] font-bold text-rose-400 hover:text-rose-500 uppercase"
                >
                  Reset Classic
                </button>
              </div>
            </div>

            {cycleBlocks.length === 0 ? (
              <p className="text-sm text-stone-400 text-center py-4">
                Add a work block to start planning
              </p>
            ) : (
              <div className="space-y-1">
                {cycleBlocks.map((b, i) => {
                  const slotKey = myDaySlotKey(b.taskId, b.subTaskId);
                  return (
                    <CycleBlockRow
                      key={b.id}
                      block={b}
                      index={i}
                      total={cycleBlocks.length}
                      selectedTask={slotKey ? myDayByKey.get(slotKey) : undefined}
                      customOpen={customBlockId === b.id}
                      subjectOptions={subjectOptions}
                      onMove={moveBlock}
                      onRemove={removeBlock}
                      onDuration={updateBlockDuration}
                      onTaskClick={handleBlockClick}
                      onClear={clearBlockTask}
                      onCustomLabel={updateCustomLabel}
                      onCloseCustom={() => setCustomBlockId(null)}
                    />
                  );
                })}
              </div>
            )}

            <div className="flex gap-2 flex-wrap pt-1">
              <button
                onClick={() => addBlock("work")}
                className="px-2.5 py-1 text-[10px] font-bold border-2 border-dashed border-rose-300 text-rose-400 rounded-lg hover:bg-rose-50"
              >
                + Empty work
              </button>
              <span className="text-[10px] text-stone-300 self-center">
                Breaks are in the cycle palette
              </span>
            </div>

            {cycleBlocks.length > 0 && (
              <div className="pt-2 border-t border-cream-100">
                <p className="text-[10px] font-bold text-stone-400 uppercase tracking-wider mb-1">Schedule ({totalMinutes}m)</p>
                <div className="space-y-0.5">
                  {scheduleTimes.map(({ block, start, end }, i) => {
                    const isWork = block.type === "work";
                    return (
                      <div key={i} className="flex items-center gap-2 text-[10px]">
                        <span className="w-10 text-right font-bold text-stone-400 flex-shrink-0">{formatTime(start)}</span>
                        <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${isWork ? "bg-rose-400" : "bg-mint-400"}`} />
                        <span className={`font-bold min-w-[50px] ${isWork ? "text-rose-500" : "text-mint-500"}`}>
                          {getBlockLabel(block)}
                        </span>
                        <span className="text-stone-400">{block.duration}m</span>
                        <span className="flex-1 text-stone-500 truncate">
                          {block.subTaskName
                            ? `${block.taskName ? `${block.taskName} → ` : ""}${block.subTaskName}`
                            : block.taskName || (isWork ? <span className="text-stone-300 italic">no task</span> : "")}
                        </span>
                        <span className="w-10 text-right text-stone-400 flex-shrink-0">{formatTime(end)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        <CyclePalette
          tasks={myDayTasks}
          assignedLabels={assignedLabels}
          onTaskTap={addTask}
          onAddBreak={addBreak}
          breakMinutes={{ short: settings.shortBreak, long: settings.longBreak }}
          onGoToTodos={onGoToTodos}
          loading={myDayLoading}
          className="order-first lg:order-none lg:sticky lg:top-4"
        />
      </div>

      <DragOverlay dropAnimation={null}>
        {activeTask ? (
          <TaskDragChip task={activeTask} className="shadow-lg ring-2 ring-rose-200 rotate-2" />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function getBlockLabel(b: CycleBlock) {
  return b.type === "work" ? "Work" : b.type === "short-break" ? "Break" : "Long Break";
}

function CycleBlockRow({
  block,
  index,
  total,
  selectedTask,
  customOpen,
  subjectOptions,
  onMove,
  onRemove,
  onDuration,
  onTaskClick,
  onClear,
  onCustomLabel,
  onCloseCustom,
}: {
  block: CycleBlock;
  index: number;
  total: number;
  selectedTask?: MyDayTask;
  customOpen: boolean;
  subjectOptions: string[];
  onMove: (id: number, dir: -1 | 1) => void;
  onRemove: (id: number) => void;
  onDuration: (id: number, dur: number) => void;
  onTaskClick: (block: CycleBlock) => void;
  onClear: (id: number) => void;
  onCustomLabel: (id: number, topic: string, name: string) => void;
  onCloseCustom: () => void;
}) {
  const isWork = block.type === "work";
  const { setNodeRef, isOver } = useDroppable({
    id: `work-block:${block.id}`,
    data: { type: "work-block", blockId: block.id },
    disabled: !isWork,
  });

  const taskLabel = selectedTask
    ? selectedTask.subTaskName
      ? `${selectedTask.title} → ${selectedTask.subTaskName}`
      : `${selectedTask.moduleName ? `${selectedTask.moduleName} — ` : ""}${selectedTask.title}`
    : block.subTaskName
      ? `${block.taskName ? `${block.taskName} → ` : ""}${block.subTaskName}`
      : block.taskName || block.taskTopic || "";
  const hasTask = !!block.taskId || !!taskLabel;

  return (
    <div>
      <div
        ref={setNodeRef}
        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border transition-colors ${
          isWork ? "border-rose-200 bg-rose-50/40" : "border-mint-200 bg-mint-50/40"
        } ${isOver ? "ring-2 ring-amber-300 border-amber-300 bg-amber-50/60" : ""}`}
      >
        <button onClick={() => onMove(block.id, -1)} disabled={index === 0} className="text-stone-300 hover:text-stone-500 disabled:opacity-20 text-xs leading-none">&#8593;</button>
        <button onClick={() => onMove(block.id, 1)} disabled={index === total - 1} className="text-stone-300 hover:text-stone-500 disabled:opacity-20 text-xs leading-none">&#8595;</button>
        <span className={`text-xs font-bold min-w-[60px] ${isWork ? "text-rose-500" : "text-mint-500"}`}>
          {getBlockLabel(block)}
        </span>
        <BlockDurationInput
          duration={block.duration}
          onChange={(next) => onDuration(block.id, next)}
        />
        <span className="text-[10px] text-stone-400">m</span>
        {isWork ? (
          <>
            <button
              type="button"
              onClick={() => onTaskClick(block)}
              className={`flex-1 min-w-0 text-left px-2 py-1 rounded text-xs border truncate transition-colors ${
                hasTask
                  ? "border-rose-200 bg-rose-50/60 text-rose-600 font-medium"
                  : "border-dashed border-cream-200 text-stone-300 italic hover:border-cream-300"
              }`}
            >
              {taskLabel || (isOver ? "Drop to assign" : "No task — tap to customise")}
            </button>
            {hasTask && (
              <button
                onClick={() => onClear(block.id)}
                title="Clear task"
                aria-label="Clear task"
                className="text-stone-300 hover:text-rose-400 text-xs font-bold px-1"
              >
                ×
              </button>
            )}
          </>
        ) : (
          <div className="flex-1" />
        )}
        <button onClick={() => onRemove(block.id)} className="text-stone-300 hover:text-rose-400 text-xs font-bold px-1">×</button>
      </div>
      {customOpen && isWork && (
        <div className="ml-12 mr-4 mt-1 mb-1 p-2 bg-cream-50 rounded-lg border border-cream-100 flex flex-wrap gap-1.5">
          <select
            value={block.taskTopic || ""}
            onChange={(e) => onCustomLabel(block.id, e.target.value, block.taskName || "")}
            className="flex-1 min-w-[120px] px-2 py-1 text-[10px] border border-cream-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-rose-300"
          >
            <option value="">Custom subject...</option>
            {subjectOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <input
            type="text"
            value={block.taskName || ""}
            onChange={(e) => onCustomLabel(block.id, block.taskTopic || "", e.target.value)}
            placeholder="Custom name"
            className="flex-1 min-w-[120px] px-2 py-1 text-[10px] border border-cream-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-rose-300"
          />
          <button onClick={onCloseCustom} className="text-[10px] font-bold text-rose-400 hover:text-rose-500">Done</button>
        </div>
      )}
    </div>
  );
}

/* ── Timer View ── */
function TimerView({
  pomoTick,
  addSession,
  settings,
  sessions,
  todos,
  modules,
  myDayTasks,
  myDayLoading,
  onGoToTodos,
  onComplete,
  onEnd,
  onNavToStats,
  onNavToLog,
  onNavToMenu,
  showToast,
  density,
}: {
  pomoTick: number;
  addSession: AddSessionFn;
  settings: PomoSettings;
  sessions: PomoSession[];
  todos: Todo[];
  modules: { _id: string; name: string }[];
  myDayTasks: MyDayTask[];
  myDayLoading: boolean;
  onGoToTodos?: () => void;
  onComplete: () => void;
  onEnd: () => void;
  onNavToStats: () => void;
  onNavToLog: () => void;
  onNavToMenu: () => void;
  showToast: (msg: string, type: "success" | "error") => void;
  density: PomoDensity;
}) {
  const timer = getTimerInstance();
  const prevPhaseRef = useRef<number | null>(null);
  const [, forceRender] = useState(0);
  const [customPhaseIdx, setCustomPhaseIdx] = useState<number | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  // Ignore the click that follows a drag, so dropping a task doesn't also add it.
  const suppressTapUntilRef = useRef(0);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const myDayByKey = new Map(
    myDayTasks.map((task) => [task.key ?? task._id, task]),
  );
  const lastSavedSession = useLastSavedSession();
  const assignedLabels = timer ? assignedSlotLabels(timer.cyclePhases) : {};

  useEffect(() => {
    // Check for cycle completion from App tick (timer instance already nulled)
    if (!timer && consumeCycleCompleted()) {
      onComplete();
      return;
    }
    if (!timer?.isRunning) return;
    const currentIdx = timer.currentPhaseIndex;
    if (prevPhaseRef.current !== null && prevPhaseRef.current !== currentIdx) {
      if (timer.isCycleComplete()) {
        stopTimer();
        onComplete();
      } else {
        showToast(`${timer.phase?.label} started!`, "success");
      }
    }
    prevPhaseRef.current = currentIdx;
  }, [pomoTick, timer, onComplete, showToast]);

  if (!timer || !timer.phase) {
    return (
      <div className="text-center py-16">
        <p className="text-stone-400">No active timer</p>
        <button onClick={onEnd} className="mt-4 text-sm text-rose-400 font-bold hover:underline">Back to menu</button>
      </div>
    );
  }

  const subjectOptions = [
    ...new Set([
      ...modules.map((m) => m.name),
      ...todos.flatMap((t) => (t.moduleName ? [t.moduleName] : [])),
      ...timer.cyclePhases.flatMap((p) => (p.taskTopic ? [p.taskTopic] : [])),
    ]),
  ].sort();

  const assignPhaseTask = (phaseIndex: number, taskKey: string) => {
    const task = myDayByKey.get(taskKey);
    if (!task) return;
    if (
      !timer.updatePhaseTask(
        phaseIndex,
        task.moduleName || task.title,
        task.title,
        task._id,
        task.subTaskId,
        task.subTaskName,
      )
    ) {
      return;
    }
    persist();
    setCustomPhaseIdx(null);
    forceRender((n) => n + 1);
  };

  const clearPhaseTask = (phaseIndex: number) => {
    if (!timer.updatePhaseTask(phaseIndex, "", "")) return;
    persist();
    forceRender((n) => n + 1);
  };

  const updatePhaseCustomLabel = (phaseIndex: number, topic: string, name: string) => {
    if (!timer.updatePhaseTask(phaseIndex, topic, name, undefined)) return;
    persist();
    forceRender((n) => n + 1);
  };

  const addTaskToQueue = (taskKey: string) => {
    if (Date.now() < suppressTapUntilRef.current) return;
    const task = myDayByKey.get(taskKey);
    if (!task) return;
    timer.addFutureTaskPhase(task, settings.work);
    persist();
    setCustomPhaseIdx(null);
    forceRender((n) => n + 1);
  };

  const addBreakToQueue = (type: "short-break" | "long-break") => {
    const dur = type === "short-break" ? settings.shortBreak : settings.longBreak;
    timer.appendPhase(type, dur);
    persist();
    setCustomPhaseIdx(null);
    forceRender((n) => n + 1);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const taskKey =
      (event.active.data.current?.taskKey as string | undefined) ??
      (event.active.data.current?.taskId as string | undefined);
    if (typeof taskKey === "string") setActiveTaskId(taskKey);
    suppressTapUntilRef.current = Date.now() + 500;
  };

  const handleDragEnd = (event: DragEndEvent) => {
    suppressTapUntilRef.current = Date.now() + 500;
    setActiveTaskId(null);
    const taskKey =
      (event.active.data.current?.taskKey as string | undefined) ??
      (event.active.data.current?.taskId as string | undefined);
    const data = event.over?.data.current as
      | { type?: string; phaseIndex?: number }
      | undefined;
    if (
      typeof taskKey !== "string" ||
      data?.type !== "phase" ||
      typeof data.phaseIndex !== "number"
    ) {
      return;
    }
    assignPhaseTask(data.phaseIndex, taskKey);
  };

  const activeTask = activeTaskId ? myDayByKey.get(activeTaskId) : undefined;

  const handleEndCycle = () => {
    if (!timer.isRunning) { stopTimer(); onEnd(); return; }
    if (timer.phase?.type === "work") {
      const elapsed = timer.stop();
      saveWorkMinutes(timer, elapsed, addSession);
    } else {
      timer.stop();
    }
    stopTimer();
    onEnd();
  };

  const handleSkip = () => {
    if (!timer.isRunning || timer.isComplete()) return;
    if (timer.phase?.type === "work") {
      const elapsed = timer.stop();
      saveWorkMinutes(timer, elapsed, addSession);
    } else {
      timer.stop();
    }
    const hasMore = timer.advancePhase();
    if (!hasMore || timer.isCycleComplete()) {
      stopTimer();
      onComplete();
    } else {
      persist();
      showToast(`Skipped to ${timer.phase?.label}`, "success");
    }
  };

  const handleTakeBreak = () => {
    if (!timer.isRunning) return;
    if (timer.phase?.type === "break") {
      // Already in break — skip it
      handleSkip();
      return;
    }
    const nextPhase = timer.cyclePhases[timer.currentPhaseIndex + 1];
    // If the next scheduled phase is already a break, advance straight to it
    // instead of inserting a back-to-back break.
    if (nextPhase?.type === "break") {
      handleSkip();
      return;
    }
    // Save current work session
    const elapsed = timer.stop();
    saveWorkMinutes(timer, elapsed, addSession);
    // Insert break and skip to it
    timer.insertBreakAfterCurrent(settings.shortBreak);
    persist();
    showToast("Break started!", "success");
  };

  const handleAddEmptyWork = () => {
    timer.appendPhase("work", settings.work);
    persist();
    setCustomPhaseIdx(null);
    forceRender((n) => n + 1);
  };

  const handleMoveFuture = (idx: number, dir: -1 | 1) => {
    if (!timer.swapFuturePhases(idx, idx + dir)) return;
    persist();
    setCustomPhaseIdx((prev) =>
      prev === idx ? idx + dir : prev === idx + dir ? idx : prev,
    );
    forceRender((n) => n + 1);
  };

  const handleDurationChange = (idx: number, nextMinutes: number) => {
    if (!timer.updatePhaseDuration(idx, nextMinutes)) return;
    persist();
    forceRender((n) => n + 1);
  };

  const handleRemoveFuture = (idx: number) => {
    if (!timer.removeFuturePhase(idx)) return;
    persist();
    setCustomPhaseIdx((prev) =>
      prev === null ? null : prev === idx ? null : prev > idx ? prev - 1 : prev,
    );
    forceRender((n) => n + 1);
  };

  const togglePause = () => {
    if (timer.isPaused) {
      unlockAudio();
      timer.resume();
    } else {
      timer.pause();
    }
    persist();
  };

  const secondsLeft = timer.getTimeLeft();
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const progress = timer.getProgress();
  const isBreak = timer.phase.type === "break";
  const finishEnd = timer.getPhaseEndTime();
  const finishLabel = finishEnd ? formatTime(finishEnd) : null;
  const taskLabel = isBreak
    ? timer.phase.label
    : formatTaskLabel(timer.topic, timer.taskName, timer.subTaskName) || "Work";

  const displayText = timer.isPaused
    ? "Paused"
    : timer.duration >= 60
      ? `${String(Math.floor(secondsLeft / 3600)).padStart(2, "0")}:${String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`
      : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  const ringColor = isBreak ? "#98d9c2" : "#f4a7b9";
  const textColor = isBreak ? "text-mint-500" : "text-rose-500";

  if (density !== "full") {
    return (
      <DenseTimerView
        density={density}
        isBreak={isBreak}
        isPaused={timer.isPaused}
        taskLabel={taskLabel}
        finishLabel={finishLabel}
        displayText={displayText}
        progress={progress}
        ringColor={ringColor}
        textColor={textColor}
        onTogglePause={togglePause}
        onTakeBreak={handleTakeBreak}
        onFinish={handleEndCycle}
      />
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={taskDndCollision}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveTaskId(null)}
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] items-start">
        <div className="text-center space-y-6">
          {/* Topic */}
          <div className="font-bold text-stone-600 font-hand text-2xl" title={taskLabel}>
            {isBreak ? (
              timer.phase.label.includes("Long") ? "Take a Long Break!" : "Take a Short Break!"
            ) : (
              <>{taskLabel}</>
            )}
          </div>

          {lastSavedSession && isBreak && (
            <div className="mx-auto max-w-md">
              <SessionWrapUpCard />
            </div>
          )}

          {/* Timer ring */}
          <TimerDial
            progress={progress}
            ringColor={ringColor}
            textColor={textColor}
            text={displayText}
            sizeClass="w-80 h-80"
            textClass="text-6xl"
          />

          {/* Phase label */}
          <div>
            <p className={`text-sm font-bold uppercase tracking-wider ${isBreak ? "text-mint-500" : "text-rose-500"}`}>
              {timer.phase.label} — {isBreak ? "Break" : "Work"}
            </p>
            {finishLabel && (
              <p className="text-[10px] font-bold text-stone-400 mt-1">
                ends at {finishLabel}
              </p>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2 justify-center flex-wrap">
            <button
              onClick={togglePause}
              className="px-5 py-2.5 bg-rose-400 hover:bg-rose-500 text-white font-bold rounded-xl text-sm transition-colors shadow-sm"
            >
              {timer.isPaused ? "Resume" : "Pause"}
            </button>
            <button
              onClick={handleTakeBreak}
              className="px-5 py-2.5 bg-mint-100 hover:bg-mint-200 text-mint-600 font-bold rounded-xl text-sm transition-colors border border-mint-200"
            >
              {timer.phase?.type === "break" ? "Skip Break" : "Take Break"}
            </button>
          </div>

          {lastSavedSession && !isBreak && (
            <div className="mx-auto max-w-md">
              <SessionWrapUpCard />
            </div>
          )}

          {/* Upcoming phases vertical scrollable list */}
          <UpcomingQueue
            timer={timer}
            myDayByKey={myDayByKey}
            customPhaseIdx={customPhaseIdx}
            subjectOptions={subjectOptions}
            onMove={handleMoveFuture}
            onRemove={handleRemoveFuture}
            onDuration={handleDurationChange}
            onToggleCustom={(idx) =>
              setCustomPhaseIdx((prev) => (prev === idx ? null : idx))
            }
            onClearTask={clearPhaseTask}
            onCustomLabel={updatePhaseCustomLabel}
            onCloseCustom={() => setCustomPhaseIdx(null)}
            onAddEmptyWork={handleAddEmptyWork}
          />

          {/* Today's session log */}
          <SessionLog sessions={sessions} />

          {/* Navigation */}
          <div className="flex gap-2 justify-center pt-1">
            <button onClick={onNavToStats} className="px-3 py-1.5 text-[10px] font-bold text-stone-400 hover:text-stone-600 hover:bg-cream-100 rounded-lg transition-colors">
              Stats
            </button>
            <button onClick={onNavToLog} className="px-3 py-1.5 text-[10px] font-bold text-stone-400 hover:text-stone-600 hover:bg-cream-100 rounded-lg transition-colors">
              Log
            </button>
            <button onClick={onNavToMenu} className="px-3 py-1.5 text-[10px] font-bold text-stone-400 hover:text-stone-600 hover:bg-cream-100 rounded-lg transition-colors">
              Menu
            </button>
            <span className="text-stone-200 text-[10px]">|</span>
            <button
              onClick={handleEndCycle}
              className="px-3 py-1.5 text-[10px] font-bold text-stone-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
            >
              Finish
            </button>
          </div>
        </div>

        <CyclePalette
          tasks={myDayTasks}
          assignedLabels={assignedLabels}
          onTaskTap={addTaskToQueue}
          onAddBreak={addBreakToQueue}
          breakMinutes={{ short: settings.shortBreak, long: settings.longBreak }}
          onGoToTodos={onGoToTodos}
          loading={myDayLoading}
          className="lg:sticky lg:top-4"
        />
      </div>

      <DragOverlay dropAnimation={null}>
        {activeTask ? (
          <TaskDragChip task={activeTask} className="shadow-lg ring-2 ring-rose-200 rotate-2" />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/* ── Today's session log on timer view ── */
function SessionLog({ sessions }: { sessions: PomoSession[] }) {
  const today = getTodayLocal();
  const todaySessions = sessions.filter((s) => s.date === today && s.topic !== "Break");

  // Also count break time
  const breakMinutes = sessions
    .filter((s) => s.date === today && s.topic === "Break")
    .reduce((sum, s) => sum + s.minutes, 0);

  if (todaySessions.length === 0 && breakMinutes === 0) return null;

  // Group work sessions by topic
  const groups: Record<string, number> = {};
  for (const s of todaySessions) {
    const topic = s.topic || "Work";
    groups[topic] = (groups[topic] || 0) + s.minutes;
  }

  const formatMins = (m: number) => {
    const h = Math.floor(m / 60);
    const mins = m % 60;
    if (h > 0) return `${h}h ${mins > 0 ? `${mins}m` : ""}`.trim();
    return `${mins}m`;
  };

  const entries = [
    ...Object.entries(groups).map(([topic, mins]) => `${topic}: ${formatMins(mins)}`),
    ...(breakMinutes > 0 ? [`Break: ${formatMins(breakMinutes)}`] : []),
  ];

  return (
    <div className="text-center">
      <p className="text-[9px] font-bold text-stone-400 uppercase tracking-wider mb-1">Today</p>
      {todaySessions.length === 0 && breakMinutes === 0 ? (
        <p className="text-[9px] text-stone-300 italic">first session coming up!</p>
      ) : (
        <p className="text-[10px] text-stone-500 font-medium leading-relaxed">
          {entries.join(" · ")}
        </p>
      )}
    </div>
  );
}

function UpcomingQueue({
  timer,
  myDayByKey,
  customPhaseIdx,
  subjectOptions,
  onMove,
  onRemove,
  onDuration,
  onToggleCustom,
  onClearTask,
  onCustomLabel,
  onCloseCustom,
  onAddEmptyWork,
}: {
  timer: NonNullable<ReturnType<typeof getTimerInstance>>;
  myDayByKey: Map<string, MyDayTask>;
  customPhaseIdx: number | null;
  subjectOptions: string[];
  onMove: (idx: number, dir: -1 | 1) => void;
  onRemove: (idx: number) => void;
  onDuration: (idx: number, dur: number) => void;
  onToggleCustom: (idx: number) => void;
  onClearTask: (idx: number) => void;
  onCustomLabel: (idx: number, topic: string, name: string) => void;
  onCloseCustom: () => void;
  onAddEmptyWork: () => void;
}) {
  const future = timer.cyclePhases.slice(timer.currentPhaseIndex + 1);
  const remainingMinutes = future.reduce((sum, p) => sum + p.duration, 0);

  const baseMs = timer.getPhaseEndTime()?.getTime() ?? new Date().getTime();
  const rows = future.map((phase, relativeIdx) => {
    const idx = timer.currentPhaseIndex + 1 + relativeIdx;
    const elapsedMins = future
      .slice(0, relativeIdx + 1)
      .reduce((sum, p) => sum + p.duration, 0);
    return {
      phase,
      idx,
      relativeIdx,
      endTime: new Date(baseMs + elapsedMins * 60 * 1000),
    };
  });

  return (
    <div className="bg-white rounded-xl border border-cream-200 p-3 space-y-2 text-left">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <p className="text-xs font-bold text-stone-400 uppercase tracking-wider">
            Upcoming
          </p>
          {future.length > 0 && (
            <span className="text-[10px] font-bold text-stone-400">
              {future.length} {future.length === 1 ? "block" : "blocks"} · {remainingMinutes}m
            </span>
          )}
        </div>
        {timer.phase && (
          <div className="flex items-center gap-1.5 text-[10px] min-w-0">
            <span
              className={`font-bold uppercase tracking-wider flex-shrink-0 ${
                timer.phase.type === "work" ? "text-rose-500" : "text-mint-500"
              }`}
            >
              Now
            </span>
            <span className="font-bold text-stone-500 truncate">
              {timer.phase.label} · {timer.phase.duration}m
            </span>
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-stone-400 text-center py-4">
          No upcoming blocks — tap a task or break on the right to queue more
        </p>
      ) : (
        <div className="max-h-72 overflow-y-auto space-y-1 pr-0.5">
          {rows.map(({ phase, idx, relativeIdx, endTime }) => {
            const slotKey = myDaySlotKey(phase.taskId, phase.subTaskId);
            return (
              <UpcomingPhaseRow
                key={idx}
                phase={phase}
                idx={idx}
                relativeIdx={relativeIdx}
                totalFuture={rows.length}
                endTime={endTime}
                selectedTask={slotKey ? myDayByKey.get(slotKey) : undefined}
                customOpen={customPhaseIdx === idx}
                subjectOptions={subjectOptions}
                onMove={onMove}
                onRemove={onRemove}
                onDuration={onDuration}
                onToggleCustom={onToggleCustom}
                onClear={onClearTask}
                onCustomLabel={onCustomLabel}
                onCloseCustom={onCloseCustom}
              />
            );
          })}
        </div>
      )}

      <div className="flex gap-2 flex-wrap pt-1 border-t border-cream-100">
        <button
          type="button"
          onClick={onAddEmptyWork}
          className="px-2.5 py-1 text-[10px] font-bold border-2 border-dashed border-rose-300 text-rose-400 rounded-lg hover:bg-rose-50 transition-colors"
        >
          + Empty work
        </button>
        <span className="text-[10px] text-stone-300 self-center">
          Breaks are in the cycle palette
        </span>
      </div>
    </div>
  );
}

function UpcomingPhaseRow({
  phase,
  idx,
  relativeIdx,
  totalFuture,
  endTime,
  selectedTask,
  customOpen,
  subjectOptions,
  onMove,
  onRemove,
  onDuration,
  onToggleCustom,
  onClear,
  onCustomLabel,
  onCloseCustom,
}: {
  phase: TimerPhase;
  idx: number;
  relativeIdx: number;
  totalFuture: number;
  endTime: Date;
  selectedTask?: MyDayTask;
  customOpen: boolean;
  subjectOptions: string[];
  onMove: (idx: number, dir: -1 | 1) => void;
  onRemove: (idx: number) => void;
  onDuration: (idx: number, dur: number) => void;
  onToggleCustom: (idx: number) => void;
  onClear: (idx: number) => void;
  onCustomLabel: (idx: number, topic: string, name: string) => void;
  onCloseCustom: () => void;
}) {
  const isWork = phase.type === "work";
  const { setNodeRef, isOver } = useDroppable({
    id: `phase:${idx}`,
    data: { type: "phase", phaseIndex: idx },
    disabled: !isWork,
  });

  const taskLabel = selectedTask
    ? selectedTask.subTaskName
      ? `${selectedTask.title} → ${selectedTask.subTaskName}`
      : `${selectedTask.moduleName ? `${selectedTask.moduleName} — ` : ""}${selectedTask.title}`
    : phase.subTaskName
      ? `${phase.taskName ? `${phase.taskName} → ` : ""}${phase.subTaskName}`
      : phase.taskName || phase.taskTopic || "";
  const hasTask = !!phase.taskId || !!taskLabel;
  const rowLabel = isWork
    ? phase.label
    : phase.label.includes("Long")
      ? "Long Break"
      : "Break";

  return (
    <div>
      <div
        ref={setNodeRef}
        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border transition-colors ${
          isWork ? "border-rose-200 bg-rose-50/40" : "border-mint-200 bg-mint-50/40"
        } ${isOver ? "ring-2 ring-amber-300 border-amber-300 bg-amber-50/60" : ""}`}
      >
        <button
          type="button"
          onClick={() => onMove(idx, -1)}
          disabled={relativeIdx === 0}
          aria-label={`Move ${rowLabel} up`}
          className="text-stone-300 hover:text-stone-500 disabled:opacity-20 text-xs leading-none"
        >
          &#8593;
        </button>
        <button
          type="button"
          onClick={() => onMove(idx, 1)}
          disabled={relativeIdx === totalFuture - 1}
          aria-label={`Move ${rowLabel} down`}
          className="text-stone-300 hover:text-stone-500 disabled:opacity-20 text-xs leading-none"
        >
          &#8595;
        </button>
        <span
          className={`text-xs font-bold min-w-[60px] flex-shrink-0 ${
            isWork ? "text-rose-500" : "text-mint-500"
          }`}
        >
          {rowLabel}
        </span>
        <BlockDurationInput
          duration={phase.duration}
          onChange={(next) => onDuration(idx, next)}
        />
        <span className="text-[10px] text-stone-400 flex-shrink-0">m</span>
        {isWork ? (
          <>
            <button
              type="button"
              onClick={() => onToggleCustom(idx)}
              className={`flex-1 min-w-0 text-left px-2 py-1 rounded text-xs border truncate transition-colors ${
                hasTask
                  ? "border-rose-200 bg-rose-50/60 text-rose-600 font-medium"
                  : "border-dashed border-cream-200 text-stone-300 italic hover:border-cream-300"
              }`}
            >
              {taskLabel || (isOver ? "Drop to assign" : "No task — tap to customise")}
            </button>
            {hasTask && (
              <button
                type="button"
                onClick={() => onClear(idx)}
                title="Clear task"
                aria-label="Clear task"
                className="text-stone-300 hover:text-rose-400 text-xs font-bold px-1 flex-shrink-0"
              >
                ×
              </button>
            )}
          </>
        ) : (
          <div className="flex-1" />
        )}
        <span className="text-[10px] text-stone-400 tabular-nums flex-shrink-0">
          {formatTime(endTime)}
        </span>
        <button
          type="button"
          onClick={() => onRemove(idx)}
          aria-label={`Remove ${rowLabel}`}
          className="text-stone-300 hover:text-rose-400 text-xs font-bold px-1 flex-shrink-0"
        >
          ×
        </button>
      </div>
      {customOpen && isWork && (
        <div className="ml-12 mr-4 mt-1 mb-1 p-2 bg-cream-50 rounded-lg border border-cream-100 flex flex-wrap gap-1.5">
          <select
            value={phase.taskTopic || ""}
            onChange={(e) => onCustomLabel(idx, e.target.value, phase.taskName || "")}
            className="flex-1 min-w-[120px] px-2 py-1 text-[10px] border border-cream-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-rose-300"
          >
            <option value="">Custom subject...</option>
            {subjectOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <input
            type="text"
            value={phase.taskName || ""}
            onChange={(e) => onCustomLabel(idx, phase.taskTopic || "", e.target.value)}
            placeholder="Custom name"
            className="flex-1 min-w-[120px] px-2 py-1 text-[10px] border border-cream-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-rose-300"
          />
          <button
            type="button"
            onClick={onCloseCustom}
            className="text-[10px] font-bold text-rose-400 hover:text-rose-500"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}

/* ── Stopwatch View ── */
const RING_R = 100;
const RING_GAP = 12;
const RING_STROKE = 8;

function StopwatchView({
  addSession,
  myDayTasks,
  myDayLoading,
  onGoToTodos,
  onEnd,
  density,
}: {
  pomoTick: number;
  addSession: AddSessionFn;
  myDayTasks: MyDayTask[];
  myDayLoading: boolean;
  onGoToTodos?: () => void;
  onEnd: () => void;
  showToast: (msg: string, type: "success" | "error") => void;
  density: PomoDensity;
}) {
  const timer = getTimerInstance();
  const lastSavedSession = useLastSavedSession();
  const [, forceRender] = useState(0);
  const [selectingTask, setSelectingTask] = useState(false);
  const [nextTaskId, setNextTaskId] = useState("");

  if (!timer || timer.mode !== "stopwatch") {
    return (
      <div className="text-center py-16">
        <p className="text-stone-400">No active stopwatch</p>
        <button onClick={onEnd} className="mt-4 text-sm text-amber-400 font-bold hover:underline">Back</button>
      </div>
    );
  }

  const elapsed = timer.getElapsedSeconds();
  const mins = Math.floor(elapsed / 60);
  const secs = elapsed % 60;
  const rings = timer.getRingProgresses();
  const maxRings = 4;
  const isWork = timer.subMode === "work";
  const nextTask = myDayTasks.find((t) => (t.key ?? t._id) === nextTaskId);

  const handleEnd = () => {
    const elapsedMins = timer.stop();
    if (elapsedMins > 0 && timer.subMode === "work") {
      saveWorkMinutes(timer, elapsedMins, addSession);
    }
    stopTimer();
    onEnd();
  };

  const handleTakeBreak = () => {
    const workMins = timer.stop();
    if (workMins > 0) saveWorkMinutes(timer, workMins, addSession);
    timer.startBreak();
    persist();
    forceRender((n) => n + 1);
  };

  const handleResumeWork = () => {
    timer.stop(); // discard break time
    persist(); // clear the running record while choosing the next task
    setSelectingTask(true);
  };

  const handleConfirmTask = () => {
    if (!nextTask) {
      setNextTaskId("");
      return;
    }
    timer.initStopwatch(
      nextTask.moduleName || nextTask.title,
      nextTask.title,
      nextTask._id,
      nextTask.subTaskId,
      nextTask.subTaskName,
    );
    persist();
    setSelectingTask(false);
    forceRender((n) => n + 1);
  };

  const handleTogglePause = () => {
    if (timer.isPaused) timer.resume();
    else timer.pause();
    persist();
    forceRender((n) => n + 1);
  };

  const ringColor = isWork ? "#f4a7b9" : "#98d9c2";
  const accentColor = isWork ? "text-amber-600" : "text-mint-500";
  const bgColor = isWork ? "bg-amber-400 hover:bg-amber-500" : "bg-mint-600 hover:bg-mint-500";
  const dialSize = density === "full"
    ? "w-72 h-72"
    : density === "compact"
      ? "w-[min(14rem,78vw)] h-[min(14rem,78vw)]"
      : density === "tiny"
        ? "w-[min(11rem,72vw)] h-[min(11rem,72vw)]"
        : "w-[min(8rem,68vw)] h-[min(8rem,68vw)]";
  const digitSize = density === "full"
    ? "text-5xl"
    : density === "compact"
      ? "text-4xl"
      : density === "tiny"
        ? "text-3xl"
        : "text-2xl";
  const controlSize = density === "full" ? "px-5 py-2.5 text-sm" : "px-3 py-1.5 text-[11px]";

  // Task selector (shown after break ends)
  if (selectingTask) {
    return (
      <div className="space-y-4">
        <h3 className="text-lg font-bold font-hand text-3xl text-stone-600">Next Task</h3>
        {lastSavedSession && <SessionWrapUpCard />}
        <div className="bg-white rounded-xl border border-cream-200 p-4 space-y-3 max-h-64 overflow-y-auto">
          <p className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">
            From My Day
          </p>
          <MyDayTaskPicker
            tasks={myDayTasks}
            selectedId={nextTaskId}
            onSelect={setNextTaskId}
            onGoToTodos={onGoToTodos}
            loading={myDayLoading}
          />
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => {
              clearTimer();
              onEnd();
            }}
            className="flex-1 py-2.5 bg-cream-100 hover:bg-cream-200 text-stone-500 font-bold rounded-xl text-sm transition-colors"
          >
            End
          </button>
          <button onClick={handleConfirmTask} disabled={!nextTask} className="flex-1 py-2.5 bg-amber-400 hover:bg-amber-500 disabled:bg-stone-200 text-white font-bold rounded-xl text-sm transition-colors shadow-sm">
            Start Work
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        density === "full"
          ? "text-center space-y-5"
          : "flex flex-1 flex-col items-center justify-center gap-3 text-center"
      }
    >
      {density !== "micro" && (
        <div className="max-w-full truncate px-1 font-bold text-stone-600 font-hand text-2xl">
          {isWork
            ? formatTaskLabel(timer.topic, timer.taskName, timer.subTaskName) || "Working..."
            : "Break"}
        </div>
      )}

      {density === "full" && lastSavedSession && !isWork && (
        <div className="mx-auto max-w-md">
          <SessionWrapUpCard />
        </div>
      )}

      {/* Multi-ring */}
      <div className={`relative ${dialSize} flex-shrink-0 mx-auto flex items-center justify-center`}>
        <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 240 240">
          {Array.from({ length: maxRings }).map((_, i) => {
            const r = RING_R - i * RING_GAP;
            const prog = rings[i]?.progress ?? (i < rings.length ? 100 : 0);
            return (
              <circle
                key={i}
                cx="120" cy="120" r={r}
                fill="none"
                stroke={ringColor}
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * r}
                strokeDashoffset={prog > 0 ? (2 * Math.PI * r) - (prog / 100) * (2 * Math.PI * r) : 2 * Math.PI * r}
                className="transition-all duration-500"
                style={{ opacity: prog > 0 ? (i === rings.length - 1 ? 1 : 0.4) : 0.1 }}
              />
            );
          })}
        </svg>
        <span className={`${digitSize} font-bold font-pomo relative z-10 ${accentColor}`}>
          {timer.isPaused ? "Paused" : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`}
        </span>
      </div>

      <div className={`flex flex-wrap justify-center ${density === "full" ? "gap-2" : "gap-1.5"}`}>
        <button
          onClick={handleTogglePause}
          className={`text-white font-bold rounded-xl transition-colors shadow-sm ${bgColor} ${controlSize}`}
        >
          {timer.isPaused ? "Resume" : "Pause"}
        </button>
        {isWork ? (
          <button
            onClick={handleTakeBreak}
            className={`bg-mint-600 hover:bg-mint-500 text-white font-bold rounded-xl transition-colors shadow-sm ${controlSize}`}
          >
            Break
          </button>
        ) : (
          <button
            onClick={handleResumeWork}
            className={`bg-amber-400 hover:bg-amber-500 text-white font-bold rounded-xl transition-colors shadow-sm ${controlSize}`}
          >
            Work
          </button>
        )}
        <button
          onClick={handleEnd}
          className={`bg-stone-200 hover:bg-stone-300 text-stone-600 font-bold rounded-xl transition-colors ${controlSize}`}
        >
          End
        </button>
      </div>
    </div>
  );
}

function BlockDurationInput({
  duration,
  onChange,
}: {
  duration: number;
  onChange: (minutes: number) => void;
}) {
  const [draft, setDraft] = useState(String(duration));
  const [prevDuration, setPrevDuration] = useState(duration);

  if (duration !== prevDuration) {
    setPrevDuration(duration);
    setDraft(String(duration));
  }

  const commit = () => {
    const parsed = Math.round(Number(draft.trim()));
    const clamped =
      Number.isFinite(parsed) && parsed >= 1 ? Math.min(240, parsed) : 1;
    setDraft(String(clamped));
    if (clamped !== duration) onChange(clamped);
  };

  return (
    <input
      type="number"
      min={1}
      max={240}
      step={1}
      value={draft}
      aria-label="Block duration in minutes"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        }
      }}
      className="w-12 px-1.5 py-1 text-xs text-center border border-cream-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-rose-300"
    />
  );
}
