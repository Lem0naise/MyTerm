import type { CycleBlock } from "../../lib/pomo";

export interface TimerPhase {
  type: "work" | "break";
  duration: number;
  label: string;
  taskId?: string;
  taskTopic?: string;
  taskName?: string;
  subTaskId?: string;
  subTaskName?: string;
}

export class PomoTimer {
  mode: "timer" | "stopwatch" = "timer";
  subMode: "work" | "break" = "work";
  startTime: Date | null = null;
  endTime: Date | null = null;
  duration = 0;
  phase: TimerPhase | null = null;
  topic = "";
  taskName = "";
  taskId?: string;
  subTaskId?: string;
  subTaskName?: string;
  isRunning = false;
  isPaused = false;
  pausedTime: Date | null = null;
  cyclePhases: TimerPhase[] = [];
  currentPhaseIndex = 0;
  totalWorkMinutes = 0;
  lastElapsedMins = 0;
  splashUntil: Date | null = null;
  splashLabel = "";

  /** Enter splash buffer after a phase completes. The next phase starts after `seconds`. */
  enterSplash(seconds = 10) {
    this.splashUntil = new Date(Date.now() + seconds * 1000);
    this.splashLabel = this.phase?.type === "work" ? "BREAK TIME" : "WORK STARTING";
    this.isRunning = false;
  }

  /** Check if we're in the splash buffer period */
  isInSplash(): boolean {
    return this.splashUntil !== null;
  }

  /** Exit splash and advance to the next phase. Returns false if cycle is complete. */
  exitSplash(): boolean {
    this.splashUntil = null;
    const hasMore = this.advancePhase();
    if (!hasMore || this.isCycleComplete()) {
      return false;
    }
    return true;
  }

  initCycleWithBlocks(blocks: CycleBlock[]) {
    this.reset();
    this.mode = "timer";
    let workCount = 0;
    this.cyclePhases = blocks.map((block) => {
      if (block.type === "work") {
        workCount++;
        return {
          type: "work" as const,
          duration: block.duration,
          label: `Work ${workCount}`,
          taskId: block.taskId,
          taskTopic: block.taskTopic,
          taskName: block.taskName,
          subTaskId: block.subTaskId,
          subTaskName: block.subTaskName,
        };
      }
      return {
        type: "break" as const,
        duration: block.duration,
        label:
          block.type === "long-break" ? "Long Break" : "Short Break",
      };
    });
    this.startNextPhase();
  }

  initClassic(work: number, shortBreak: number, longBreak: number, topic: string, taskName = "") {
    this.reset();
    this.topic = topic;
    this.taskName = taskName;
    this.cyclePhases = [
      { type: "work", duration: work, label: "Work 1" },
      { type: "break", duration: shortBreak, label: "Short Break" },
      { type: "work", duration: work, label: "Work 2" },
      { type: "break", duration: longBreak, label: "Long Break" },
    ];
    this.startNextPhase();
  }

  initStopwatch(
    topic: string,
    taskName = "",
    taskId?: string,
    subTaskId?: string,
    subTaskName?: string,
  ) {
    this.reset();
    this.mode = "stopwatch";
    this.subMode = "work";
    this.topic = topic;
    this.taskName = taskName;
    this.taskId = taskId;
    this.subTaskId = subTaskId;
    this.subTaskName = subTaskName;
    this.startTime = new Date();
    this.isRunning = true;
  }

  /** Switch to break time. Callers stop/save the work phase first. */
  startBreak(): void {
    this.subMode = "break";
    this.topic = "Break";
    this.taskName = "";
    this.taskId = undefined;
    this.subTaskId = undefined;
    this.subTaskName = undefined;
    this.startTime = new Date();
    this.isRunning = true;
  }

  private reset() {
    this.startTime = null;
    this.endTime = null;
    this.duration = 0;
    this.phase = null;
    this.topic = "";
    this.taskName = "";
    this.taskId = undefined;
    this.subTaskId = undefined;
    this.subTaskName = undefined;
    this.isRunning = false;
    this.isPaused = false;
    this.pausedTime = null;
    this.cyclePhases = [];
    this.currentPhaseIndex = 0;
  }

  private startNextPhase(): boolean {
    if (this.currentPhaseIndex >= this.cyclePhases.length) return false;
    const phase = this.cyclePhases[this.currentPhaseIndex];
    this.phase = phase;
    this.duration = phase.duration;
    this.topic = phase.taskTopic || "";
    this.taskName = phase.taskName || "";
    this.taskId = phase.taskId;
    this.subTaskId = phase.subTaskId;
    this.subTaskName = phase.subTaskName;
    this.startTime = new Date();
    this.endTime = new Date(
      this.startTime.getTime() + this.duration * 60 * 1000,
    );
    this.isRunning = true;
    this.isPaused = false;
    this.pausedTime = null;
    return true;
  }

  pause() {
    if (!this.isRunning || this.isPaused) return;
    this.isPaused = true;
    this.pausedTime = new Date();
  }

  resume() {
    if (!this.isPaused || !this.pausedTime) return;
    const pauseDuration = new Date().getTime() - this.pausedTime.getTime();
    if (this.endTime) {
      this.endTime = new Date(this.endTime.getTime() + pauseDuration);
    }
    if (this.startTime) {
      this.startTime = new Date(this.startTime.getTime() + pauseDuration);
    }
    this.isPaused = false;
    this.pausedTime = null;
  }

  stop(): number {
    this.isRunning = false;
    let mins = 0;
    if (this.startTime) {
      const now = Date.now();
      let elapsedMs = now - this.startTime.getTime();
      // An active pause has not been folded into startTime by resume() yet.
      if (this.isPaused && this.pausedTime) {
        elapsedMs -= now - this.pausedTime.getTime();
      }
      // Ignore accidental starts shorter than 30 seconds.
      mins = elapsedMs >= 30_000 ? Math.max(1, Math.round(elapsedMs / 1000 / 60)) : 0;
      if (
        mins > 0 &&
        (this.mode === "stopwatch" ? this.subMode === "work" : this.phase?.type === "work")
      ) {
        this.totalWorkMinutes += mins;
      }
      this.lastElapsedMins = mins;
    }
    this.isPaused = false;
    this.pausedTime = null;
    return mins;
  }

  addWorkMinutes(mins: number) {
    this.totalWorkMinutes += mins;
  }

  /** Save elapsed work from current phase, then skip to next */
  skip(): number {
    const elapsed = this.stop();
    this.advancePhase();
    return elapsed;
  }

  getTimeLeft(): number {
    if (!this.isRunning || this.isPaused) {
      if (this.isPaused && this.pausedTime && this.endTime) {
        return Math.max(0, Math.floor((this.endTime.getTime() - this.pausedTime.getTime()) / 1000));
      }
      return 0;
    }
    if (!this.endTime) return 0;
    return Math.max(0, Math.floor((this.endTime.getTime() - new Date().getTime()) / 1000));
  }

  getProgress(): number {
    if (!this.isRunning) return 0;
    const total = this.duration * 60;
    const left = this.getTimeLeft();
    const done = total - left;
    return Math.min(100, Math.round((done / total) * 100 * 10) / 10);
  }

  /**
   * Projected end of the current phase. While paused the clock is frozen, so
   * the wall-clock finish time keeps moving by the elapsed pause.
   */
  getPhaseEndTime(): Date | null {
    if (!this.endTime) return null;
    if (this.isPaused && this.pausedTime) {
      return new Date(
        this.endTime.getTime() + (Date.now() - this.pausedTime.getTime()),
      );
    }
    return this.endTime;
  }

  isComplete(): boolean {
    if (this.mode === "stopwatch") return false;
    return this.isRunning && !this.isPaused && this.getTimeLeft() === 0;
  }

  isCycleComplete(): boolean {
    if (this.mode === "stopwatch") return false;
    return this.currentPhaseIndex >= this.cyclePhases.length;
  }

  /** Seconds counting UP for stopwatch display */
  getElapsedSeconds(): number {
    if (!this.startTime) return 0;
    const base = this.isPaused && this.pausedTime
      ? this.pausedTime.getTime() - this.startTime.getTime()
      : new Date().getTime() - this.startTime.getTime();
    return Math.max(0, Math.floor(base / 1000));
  }

  /** Multi-ring progress: each entry is { progress: 0-100 } for a 30-min block */
  getRingProgresses(): { progress: number }[] {
    const totalSecs = this.getElapsedSeconds();
    const blockSecs = 25 * 60; // 25 * 60
    const fullRings = Math.floor(totalSecs / blockSecs);
    const partial = totalSecs % blockSecs;
    const rings: { progress: number }[] = [];
    for (let i = 0; i < fullRings; i++) {
      rings.push({ progress: 100 });
    }
    if (partial > 0 || rings.length === 0) {
      rings.push({ progress: Math.min(100, Math.round((partial / blockSecs) * 1000) / 10) });
    }
    return rings;
  }

  advancePhase(): boolean {
    this.currentPhaseIndex++;
    return this.startNextPhase();
  }

  getCompletedWorkMinutes(): number {
    return this.totalWorkMinutes;
  }

  getScheduleInfo() {
    if (!this.endTime) return { nextPhaseTime: null, cycleEndTime: null, nextPhaseLabel: "" };
    let cycleEnd = new Date(this.endTime);
    for (let i = this.currentPhaseIndex + 1; i < this.cyclePhases.length; i++) {
      cycleEnd = new Date(cycleEnd.getTime() + this.cyclePhases[i].duration * 60 * 1000);
    }
    const nextPhaseLabel =
      this.currentPhaseIndex + 1 < this.cyclePhases.length
        ? this.cyclePhases[this.currentPhaseIndex + 1].label
        : "None";
    return {
      nextPhaseTime: new Date(this.endTime),
      cycleEndTime: cycleEnd,
      nextPhaseLabel,
    };
  }

  /** Update task info on a future phase by index */
  updatePhaseTask(
    idx: number,
    taskTopic: string,
    taskName: string,
    taskId?: string,
    subTaskId?: string,
    subTaskName?: string,
  ): boolean {
    if (idx <= this.currentPhaseIndex || idx >= this.cyclePhases.length) return false;
    const phase = this.cyclePhases[idx];
    if (phase.type !== "work") return false;
    phase.taskId = taskId || undefined;
    phase.taskTopic = taskTopic;
    phase.taskName = taskName;
    phase.subTaskId = subTaskId || undefined;
    phase.subTaskName = subTaskName || undefined;
    return true;
  }

  private renumberFutureWorkPhases() {
    let workCount = 0;
    for (let i = 0; i < this.cyclePhases.length; i++) {
      if (this.cyclePhases[i].type === "work") {
        workCount++;
        if (i > this.currentPhaseIndex) {
          this.cyclePhases[i].label = `Work ${workCount}`;
        }
      }
    }
  }

  /** Swap two future phases by index */
  swapFuturePhases(a: number, b: number): boolean {
    const min = this.currentPhaseIndex + 1;
    if (a < min || b < min || a >= this.cyclePhases.length || b >= this.cyclePhases.length) return false;
    const temp = this.cyclePhases[a];
    this.cyclePhases[a] = this.cyclePhases[b];
    this.cyclePhases[b] = temp;
    this.renumberFutureWorkPhases();
    return true;
  }

  /** Update duration of a future phase (clamped to 1 min minimum) */
  updatePhaseDuration(idx: number, newDuration: number): boolean {
    const min = this.currentPhaseIndex + 1;
    if (idx < min || idx >= this.cyclePhases.length) return false;
    this.cyclePhases[idx].duration = Math.max(1, Math.round(newDuration));
    return true;
  }

  /** Skip a future break (advance through it immediately) */
  skipFutureBreak(idx: number): boolean {
    if (idx !== this.currentPhaseIndex || idx >= this.cyclePhases.length) return false;
    if (this.cyclePhases[idx].type !== "break") return false;
    this.currentPhaseIndex++;
    return this.startNextPhase();
  }

  /** Append a new phase to the end of the cycle */
  appendPhase(
    type: "work" | "short-break" | "long-break",
    duration: number,
    taskTopic?: string,
    taskName?: string,
    taskId?: string,
    subTaskId?: string,
    subTaskName?: string,
  ) {
    let workCount = 0;
    for (const p of this.cyclePhases) {
      if (p.type === "work") workCount++;
    }
    const phase: TimerPhase = {
      type: type === "work" ? "work" : "break",
      duration: Math.max(1, Math.round(duration)),
      label: type === "work" ? `Work ${workCount + 1}` : type === "long-break" ? "Long Break" : "Short Break",
      taskId: type === "work" ? taskId : undefined,
      taskTopic: type === "work" ? taskTopic : undefined,
      taskName: type === "work" ? taskName : undefined,
      subTaskId: type === "work" ? subTaskId : undefined,
      subTaskName: type === "work" ? subTaskName : undefined,
    };
    this.cyclePhases.push(phase);
  }

  /**
   * Fill the last blank upcoming work phase with a task, or append a new work
   * phase. Mirrors `addTaskToCycle` from the setup builder.
   */
  addFutureTaskPhase(
    task: {
      _id: string;
      title: string;
      moduleName?: string;
      subTaskId?: string;
      subTaskName?: string;
    },
    workMinutes: number,
  ) {
    const topic = task.moduleName || task.title;
    for (let i = this.cyclePhases.length - 1; i > this.currentPhaseIndex; i--) {
      const phase = this.cyclePhases[i];
      if (
        phase.type === "work" &&
        !phase.taskId &&
        !phase.taskName &&
        !phase.taskTopic
      ) {
        phase.taskId = task._id;
        phase.taskTopic = topic;
        phase.taskName = task.title;
        phase.subTaskId = task.subTaskId;
        phase.subTaskName = task.subTaskName;
        return;
      }
    }
    this.appendPhase(
      "work",
      workMinutes,
      topic,
      task.title,
      task._id,
      task.subTaskId,
      task.subTaskName,
    );
  }

  /** Remove a future phase by index */
  removeFuturePhase(idx: number): boolean {
    if (idx <= this.currentPhaseIndex || idx >= this.cyclePhases.length) return false;
    this.cyclePhases.splice(idx, 1);
    this.renumberFutureWorkPhases();
    return true;
  }

  /** Insert a break after the current phase and skip to it */
  insertBreakAfterCurrent(duration: number): boolean {
    const insertIdx = this.currentPhaseIndex + 1;
    const breakPhase: TimerPhase = {
      type: "break",
      duration,
      label: duration >= 15 ? "Long Break" : "Short Break",
    };
    this.cyclePhases.splice(insertIdx, 0, breakPhase);
    this.currentPhaseIndex++;
    return this.startNextPhase();
  }
}
