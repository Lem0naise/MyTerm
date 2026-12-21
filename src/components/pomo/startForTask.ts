import { startTimer } from "./timerState";
import { getPreferences } from "../../data/preferencesStore";
import type { CycleBlock } from "../../lib/pomo";

export interface StartableTask {
  _id: string;
  title: string;
  moduleName?: string;
  subTaskId?: string;
  subTaskName?: string;
}

/**
 * Kick off a single work pomo pre-assigned to a task. PomoView picks the
 * running timer up on mount, so the caller only needs to switch tabs.
 */
export function startPomoForTask(task: StartableTask): void {
  const settings = getPreferences().pomo;
  const block: CycleBlock = {
    type: "work",
    duration: settings.work,
    id: Date.now() + Math.floor(Math.random() * 1000000),
    taskId: task._id,
    taskTopic: task.moduleName || task.title,
    taskName: task.title,
    subTaskId: task.subTaskId,
    subTaskName: task.subTaskName,
  };
  startTimer([block]);
}
