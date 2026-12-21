import type { CycleBlock } from "./pomo";

export interface CycleTask {
  _id: string;
  title: string;
  moduleName?: string;
  subTaskId?: string;
  subTaskName?: string;
}

/** A work block that has no task or custom label yet. */
export function isBlankWorkBlock(block: CycleBlock): boolean {
  return (
    block.type === "work" &&
    !block.taskId &&
    !block.taskName &&
    !block.taskTopic
  );
}

export function createEmptyCycle(workMinutes: number, id: number): CycleBlock[] {
  return [{ type: "work", duration: Math.max(1, workMinutes), id }];
}

/**
 * Fill the last blank work block, or append a new work block. Repeated taps for
 * the same task intentionally create repeated work blocks.
 */
export function addTaskToCycle(
  blocks: CycleBlock[],
  task: CycleTask,
  workMinutes: number,
  id: number,
): CycleBlock[] {
  const next = blocks.map((block) => ({ ...block }));
  let blankIndex = -1;
  for (let index = next.length - 1; index >= 0; index--) {
    if (isBlankWorkBlock(next[index])) {
      blankIndex = index;
      break;
    }
  }

  const taskFields = {
    taskId: task._id,
    taskTopic: task.moduleName || task.title,
    taskName: task.title,
    subTaskId: task.subTaskId,
    subTaskName: task.subTaskName,
  };

  if (blankIndex >= 0) {
    next[blankIndex] = { ...next[blankIndex], ...taskFields };
  } else {
    next.push({
      type: "work",
      duration: Math.max(1, workMinutes),
      id,
      ...taskFields,
    });
  }
  return next;
}

/**
 * Append a break. A lone blank work placeholder is consumed so a break tapped
 * first becomes the first block rather than leaving an empty work slot.
 */
export function addBreakToCycle(
  blocks: CycleBlock[],
  type: "short-break" | "long-break",
  duration: number,
  id: number,
): CycleBlock[] {
  const next = blocks.map((block) => ({ ...block }));
  if (next.length === 1 && isBlankWorkBlock(next[0])) {
    return [{ type, duration: Math.max(1, duration), id }];
  }
  next.push({ type, duration: Math.max(1, duration), id });
  return next;
}

/** Remove the newest block, restoring the blank placeholder if the plan empties. */
export function undoLastBlock(
  blocks: CycleBlock[],
  workMinutes: number,
  id: number,
): CycleBlock[] {
  const next = blocks.slice(0, -1).map((block) => ({ ...block }));
  return next.length > 0 ? next : createEmptyCycle(workMinutes, id);
}
