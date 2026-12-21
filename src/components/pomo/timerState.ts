import { useSyncExternalStore } from "react";
import { PomoTimer } from "./PomoTimer";
import type { CycleBlock } from "../../lib/pomo";
import { unlockAudio } from "./sound";

let instance: PomoTimer | null = null;
let hasRestored = false;

export let lastCompletedInfo: { mins: number; topic: string } = { mins: 0, topic: "" };

export const PERSIST_KEY = "unitrack:pomo:timer";

// External pub/sub so only timer-aware UI (PomoView, FloatingPomo, SplashHost)
// re-renders on ticks instead of the entire App tree.
let tickVersion = 0;
const tickListeners = new Set<() => void>();

export function notifyTimerChange(): void {
  tickVersion += 1;
  for (const listener of tickListeners) {
    listener();
  }
}

function subscribeTimerTick(listener: () => void): () => void {
  tickListeners.add(listener);
  return () => {
    tickListeners.delete(listener);
  };
}

function getTimerTick(): number {
  return tickVersion;
}

export function useTimerTick(): number {
  return useSyncExternalStore(subscribeTimerTick, getTimerTick, getTimerTick);
}

export interface LastSavedSession {
  sessionId?: string;
  taskId?: string;
  subTaskId?: string;
  taskName?: string;
  subTaskName?: string;
  topic: string;
  minutes: number;
  completedAt: number;
}

let lastSavedSession: LastSavedSession | null = null;
const lastSavedListeners = new Set<() => void>();

function emitLastSaved(): void {
  for (const listener of lastSavedListeners) listener();
}

export function setLastSavedSession(session: LastSavedSession | null): void {
  lastSavedSession = session;
  emitLastSaved();
}

/** Attach the persisted session id once the save mutation resolves. */
export function attachLastSavedSessionId(
  expected: LastSavedSession,
  sessionId: string,
): void {
  if (lastSavedSession !== expected) return;
  lastSavedSession = { ...expected, sessionId };
  emitLastSaved();
}

export function clearLastSavedSession(): void {
  if (lastSavedSession === null) return;
  lastSavedSession = null;
  emitLastSaved();
}

function subscribeLastSavedSession(listener: () => void): () => void {
  lastSavedListeners.add(listener);
  return () => {
    lastSavedListeners.delete(listener);
  };
}

function getLastSavedSession(): LastSavedSession | null {
  return lastSavedSession;
}

export function useLastSavedSession(): LastSavedSession | null {
  return useSyncExternalStore(
    subscribeLastSavedSession,
    getLastSavedSession,
    getLastSavedSession,
  );
}

interface PersistedTimer {
  mode: "timer" | "stopwatch";
  subMode: "work" | "break";
  topic: string;
  taskName: string;
  taskId?: string;
  subTaskId?: string;
  subTaskName?: string;
  startTime: number;
  isPaused: boolean;
  pausedTime: number | null;
  totalWorkMinutes: number;
  blocks?: CycleBlock[];
  currentPhaseIndex?: number;
  phaseEndTime?: number;
  phaseDuration?: number;
  splashUntil?: number;
  splashLabel?: string;
}

function safeRemovePersisted(): void {
  try {
    localStorage.removeItem(PERSIST_KEY);
  } catch {
    // Ignore storage failures (private browsing / quota).
  }
}

function safeSetPersisted(value: string): void {
  try {
    localStorage.setItem(PERSIST_KEY, value);
  } catch {
    // Ignore storage failures.
  }
}

/**
 * Listen for timer state written by other tabs. Fires only in tabs other than
 * the one that wrote the change (per the StorageEvent spec). Passes the new raw
 * value, or null when the timer was removed (ended/cleared elsewhere).
 */
export function subscribeToTimerChanges(
  handler: (raw: string | null) => void,
): () => void {
  const listener = (e: StorageEvent) => {
    if (e.key !== null && e.key !== PERSIST_KEY) return;
    handler(e.key === null ? null : e.newValue);
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

export function persist() {
  if (!instance || (!instance.isRunning && !instance.isInSplash())) {
    safeRemovePersisted();
    notifyTimerChange();
    return;
  }
  const data: PersistedTimer = {
    mode: instance.mode,
    subMode: instance.subMode,
    topic: instance.topic,
    taskName: instance.taskName,
    taskId: instance.taskId,
    subTaskId: instance.subTaskId,
    subTaskName: instance.subTaskName,
    startTime: instance.startTime?.getTime() ?? Date.now(),
    isPaused: instance.isPaused,
    pausedTime: instance.pausedTime?.getTime() ?? null,
    totalWorkMinutes: instance.totalWorkMinutes,
    splashUntil: instance.splashUntil?.getTime() ?? undefined,
    splashLabel: instance.splashLabel || undefined,
  };
  if (instance.mode === "timer") {
    data.blocks = instance.cyclePhases.map((p, i) => ({
      type: p.type === "break" ? (p.label === "Long Break" ? "long-break" : "short-break") : "work",
      duration: p.duration,
      id: i,
      taskId: p.taskId,
      taskTopic: p.taskTopic,
      taskName: p.taskName,
      subTaskId: p.subTaskId,
      subTaskName: p.subTaskName,
    }));
    data.currentPhaseIndex = instance.currentPhaseIndex;
    data.phaseEndTime = instance.endTime?.getTime() ?? undefined;
    data.phaseDuration = instance.duration;
  }
  safeSetPersisted(JSON.stringify(data));
  notifyTimerChange();
}

export function restoreTimer(): PomoTimer | null {
  hasRestored = true;
  try {
    const raw = localStorage.getItem(PERSIST_KEY);
    if (!raw) return null;
    const data: PersistedTimer = JSON.parse(raw);
    if (data.mode !== "timer" && data.mode !== "stopwatch") return null;

    const timer = new PomoTimer();
    timer.totalWorkMinutes = data.totalWorkMinutes || 0;

    if (data.mode === "timer") {
      if (!Array.isArray(data.blocks) || data.blocks.length === 0) {
        safeRemovePersisted();
        return null;
      }
      timer.initCycleWithBlocks(data.blocks as CycleBlock[]);
      // Fast-forward to current phase
      timer.currentPhaseIndex = data.currentPhaseIndex ?? 0;
      if (data.currentPhaseIndex !== undefined && data.currentPhaseIndex < timer.cyclePhases.length) {
        timer.phase = timer.cyclePhases[timer.currentPhaseIndex];
        timer.duration = data.phaseDuration ?? timer.phase.duration;
        timer.startTime = new Date(data.startTime);
        timer.endTime = data.phaseEndTime ? new Date(data.phaseEndTime) : null;
        timer.topic = timer.phase.taskTopic || "";
        timer.taskName = timer.phase.taskName || "";
        timer.taskId = timer.phase.taskId;
        timer.subTaskId = timer.phase.subTaskId;
        timer.subTaskName = timer.phase.subTaskName;
      }
    } else {
      timer.initStopwatch(
        data.topic,
        data.taskName,
        data.taskId,
        data.subTaskId,
        data.subTaskName,
      );
      timer.subMode = data.subMode;
      timer.startTime = new Date(data.startTime);
    }

    timer.isRunning = true;
    timer.isPaused = data.isPaused;
    if (data.isPaused && data.pausedTime) {
      timer.pausedTime = new Date(data.pausedTime);
    }
    if (data.splashUntil) {
      timer.splashUntil = new Date(data.splashUntil);
      timer.splashLabel = data.splashLabel ?? "";
      timer.isRunning = false;
    }

    instance = timer;
    notifyTimerChange();
    return timer;
  } catch {
    safeRemovePersisted();
    return null;
  }
}

export function getTimerInstance(): PomoTimer | null {
  if (!hasRestored && typeof window !== "undefined") {
    restoreTimer();
  }
  return instance;
}

export function startTimer(blocks: CycleBlock[]): PomoTimer {
  hasRestored = true;
  unlockAudio();
  instance = new PomoTimer();
  instance.initCycleWithBlocks(blocks);
  persist();
  return instance;
}

export function startStopwatch(
  topic: string,
  taskName: string,
  taskId?: string,
  subTaskId?: string,
  subTaskName?: string,
): PomoTimer {
  hasRestored = true;
  unlockAudio();
  instance = new PomoTimer();
  instance.initStopwatch(topic, taskName, taskId, subTaskId, subTaskName);
  persist();
  return instance;
}

export function stopTimer(): void {
  hasRestored = true;
  if (instance && instance.isRunning) {
    instance.stop();
  }
  lastCompletedInfo = {
    mins: instance?.getCompletedWorkMinutes() ?? 0,
    topic: instance?.topic ?? "",
  };
  cycleJustCompleted = true;
  instance = null;
  safeRemovePersisted();
  notifyTimerChange();
}

let cycleJustCompleted = false;
export function consumeCycleCompleted(): boolean {
  if (cycleJustCompleted) {
    cycleJustCompleted = false;
    return true;
  }
  return false;
}

export function clearTimer(): void {
  hasRestored = true;
  instance = null;
  safeRemovePersisted();
  notifyTimerChange();
}
