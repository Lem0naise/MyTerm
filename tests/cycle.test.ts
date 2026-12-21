import { describe, expect, it } from "vitest";
import {
  addBreakToCycle,
  addTaskToCycle,
  createEmptyCycle,
  isBlankWorkBlock,
  undoLastBlock,
} from "../src/lib/cycle";
import type { CycleBlock } from "../src/lib/pomo";

const HOC = { _id: "hoc", title: "HOC", moduleName: "Comp" };
const MLT = { _id: "mlt", title: "MLT" };

function labels(blocks: CycleBlock[]): string[] {
  return blocks.map((block) =>
    block.type === "work"
      ? `work:${block.taskName ?? "blank"}:${block.duration}`
      : `${block.type}:${block.duration}`,
  );
}

describe("focus cycle builder", () => {
  it("starts with one blank work placeholder", () => {
    const blocks = createEmptyCycle(25, 1);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: "work", duration: 25, id: 1 });
    expect(isBlankWorkBlock(blocks[0])).toBe(true);
  });

  it("fills the placeholder with the first task and appends repeats", () => {
    let blocks = createEmptyCycle(25, 1);
    blocks = addTaskToCycle(blocks, HOC, 25, 2);
    expect(labels(blocks)).toEqual(["work:HOC:25"]);
    expect(blocks[0]).toMatchObject({
      taskId: "hoc",
      taskTopic: "Comp",
      taskName: "HOC",
    });

    blocks = addTaskToCycle(blocks, HOC, 25, 3);
    expect(labels(blocks)).toEqual(["work:HOC:25", "work:HOC:25"]);
    expect(blocks[1].id).toBe(3);
  });

  it("fills the last blank work block instead of appending", () => {
    const blocks: CycleBlock[] = [
      { type: "work", duration: 25, id: 1, taskId: HOC._id, taskName: "HOC" },
      { type: "short-break", duration: 5, id: 2 },
      { type: "work", duration: 25, id: 3 },
    ];
    const next = addTaskToCycle(blocks, MLT, 25, 4);
    expect(labels(next)).toEqual([
      "work:HOC:25",
      "short-break:5",
      "work:MLT:25",
    ]);
    expect(next).toHaveLength(3);
  });

  it("does not overwrite custom labels or assigned tasks", () => {
    const blocks: CycleBlock[] = [
      {
        type: "work",
        duration: 25,
        id: 1,
        taskId: "custom-id",
        taskName: "Custom",
      },
    ];
    expect(isBlankWorkBlock(blocks[0])).toBe(false);
    const next = addTaskToCycle(blocks, HOC, 25, 2);
    expect(next).toHaveLength(2);
    expect(next[0].taskName).toBe("Custom");
  });

  it("builds the target tap sequence", () => {
    let blocks = createEmptyCycle(25, 1);
    blocks = addTaskToCycle(blocks, HOC, 25, 2);
    blocks = addBreakToCycle(blocks, "short-break", 5, 3);
    blocks = addTaskToCycle(blocks, MLT, 25, 4);
    blocks = addBreakToCycle(blocks, "short-break", 5, 5);
    blocks = addTaskToCycle(blocks, HOC, 25, 6);

    expect(labels(blocks)).toEqual([
      "work:HOC:25",
      "short-break:5",
      "work:MLT:25",
      "short-break:5",
      "work:HOC:25",
    ]);
  });

  it("consumes a lone blank placeholder when a break is tapped first", () => {
    const blocks = addBreakToCycle(createEmptyCycle(25, 1), "long-break", 20, 2);
    expect(labels(blocks)).toEqual(["long-break:20"]);
  });

  it("appends breaks after a populated plan", () => {
    let blocks = addTaskToCycle(createEmptyCycle(25, 1), HOC, 25, 2);
    blocks = addBreakToCycle(blocks, "long-break", 20, 3);
    expect(labels(blocks)).toEqual(["work:HOC:25", "long-break:20"]);
  });

  it("undoes the last block and restores the placeholder when empty", () => {
    let blocks = addTaskToCycle(createEmptyCycle(25, 1), HOC, 25, 2);
    blocks = addBreakToCycle(blocks, "short-break", 5, 3);
    expect(labels(undoLastBlock(blocks, 25, 4))).toEqual(["work:HOC:25"]);
    expect(labels(undoLastBlock([], 25, 5))).toEqual(["work:blank:25"]);
  });

  it("preserves subTaskId and subTaskName when adding a sub-task to the cycle", () => {
    const blocks = addTaskToCycle(
      createEmptyCycle(25, 1),
      {
        _id: "proj1",
        title: "Essay",
        moduleName: "History",
        subTaskId: "st-1",
        subTaskName: "Outline",
      },
      25,
      2,
    );
    expect(blocks[0]).toMatchObject({
      taskId: "proj1",
      taskTopic: "History",
      taskName: "Essay",
      subTaskId: "st-1",
      subTaskName: "Outline",
    });
  });
});
