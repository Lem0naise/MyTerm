import { useMemo, useState } from "react";
import { usePlanning } from "../../data/usePlanning";
import { navigateToSchedule } from "../../hooks/useHashTab";
import { cx } from "../../lib/cx";
import { formatDuration } from "../../lib/duration";
import {
  formatShortDate,
  isSubTaskInMyDay,
  type BehindScheduleSummary,
} from "../../lib/tasks";
import type { Todo } from "../../lib/types";
import { CaretIcon, CheckIcon, RotateIcon, SunIcon } from "../icons";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Feedback";

export function BehindScheduleSection({
  summary,
  todos,
  today,
  onOpenTodo,
  onToggleSubTaskDone,
  onAddSubTaskToMyDay,
  onReschedule,
}: {
  summary: BehindScheduleSummary;
  todos: Todo[];
  today: string;
  onOpenTodo: (todo: Todo) => void;
  onToggleSubTaskDone: (todoId: string, subTaskId: string) => void;
  onAddSubTaskToMyDay: (todoId: string, subTaskId: string) => void;
  onReschedule: (taskId?: string) => void;
}) {
  const { planning } = usePlanning();
  const [open, setOpen] = useState(true);

  const todoById = useMemo(
    () => new Map(todos.map((todo) => [todo._id, todo])),
    [todos],
  );

  if (summary.totalCount === 0) return null;

  const stepLabel = summary.totalCount === 1 ? "step" : "steps";
  const pillText =
    summary.totalMinutes > 0
      ? `${summary.totalCount} ${stepLabel} · ${formatDuration(summary.totalMinutes)}`
      : `${summary.totalCount} ${stepLabel}`;

  return (
    <section className="mb-4">
      <div className="overflow-hidden rounded-2xl border border-rose-200 bg-rose-50/30">
        <div className="flex flex-wrap items-center gap-2 border-b border-rose-100 px-3 py-2">
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
            className="flex min-w-0 items-center gap-1.5 text-left"
          >
            <CaretIcon open={open} className="h-3.5 w-3.5 text-rose-500" />
            <h2 className="font-hand text-2xl leading-none text-rose-600">
              behind schedule
            </h2>
          </button>
          <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
            {pillText}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigateToSchedule({ view: "plan" })}
            >
              Study plan
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => onReschedule(undefined)}
            >
              <RotateIcon className="h-3 w-3" />
              Auto-reschedule
            </Button>
          </div>
        </div>

        {open && (
          <div className="space-y-2.5 p-2.5">
            {summary.groups.map((group) => {
              const todo = todoById.get(group.taskId);
              return (
                <div
                  key={group.taskId}
                  className="overflow-hidden rounded-xl border border-rose-100 bg-white/80"
                >
                  <div className="flex flex-wrap items-center gap-2 border-b border-rose-50 px-3 py-2">
                    <button
                      type="button"
                      disabled={!todo}
                      onClick={() => todo && onOpenTodo(todo)}
                      className="min-w-0 truncate text-left text-xs font-bold text-stone-700 transition-colors hover:text-rose-600 disabled:cursor-default"
                    >
                      {group.title}
                    </button>
                    {group.moduleName && (
                      <Badge tone="lavender" className="max-w-[10rem] truncate">
                        {group.moduleName}
                      </Badge>
                    )}
                    <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-500">
                      {group.daysBehind}d behind
                    </span>
                    <button
                      type="button"
                      onClick={() => onReschedule(group.taskId)}
                      className="ml-auto rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-600 transition-colors hover:bg-rose-100"
                    >
                      Reschedule
                    </button>
                  </div>

                  <div className="divide-y divide-rose-50/70">
                    {group.items.map((item) => {
                      const subTask = todo?.subTasks?.find(
                        (st) => st.id === item.subTaskId,
                      );
                      const inMyDay =
                        todo && subTask
                          ? isSubTaskInMyDay(
                              todo,
                              subTask,
                              today,
                              planning.autoFillPlannedToMyDay,
                            )
                          : false;

                      return (
                        <div
                          key={item.subTaskId}
                          className="flex flex-wrap items-center gap-2 px-3 py-1.5"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onToggleSubTaskDone(group.taskId, item.subTaskId)
                            }
                            aria-label={`Mark ${item.title} done`}
                            className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border border-rose-300 bg-white transition-colors hover:border-mint-400 hover:bg-mint-50"
                          />
                          <span className="min-w-0 flex-1 truncate text-xs font-semibold text-stone-700">
                            {item.title}
                          </span>
                          <span className="flex-shrink-0 rounded bg-rose-100/80 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
                            {formatShortDate(item.plannedDate)} · {item.daysBehind}d late
                          </span>
                          {item.estimateMinutes !== null && (
                            <span className="flex-shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-500">
                              {formatDuration(item.estimateMinutes)}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={inMyDay}
                            onClick={() =>
                              onAddSubTaskToMyDay(group.taskId, item.subTaskId)
                            }
                            className={cx(
                              "inline-flex flex-shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition-colors",
                              inMyDay
                                ? "cursor-default bg-amber-100/70 text-amber-700"
                                : "bg-amber-50 text-amber-700 hover:bg-amber-100",
                            )}
                          >
                            {inMyDay ? (
                              <>
                                <CheckIcon className="h-2.5 w-2.5" />
                                In My Day
                              </>
                            ) : (
                              <>
                                <SunIcon className="h-3 w-3" />
                                + My Day
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
