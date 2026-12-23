import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  deriveModulePattern,
  formatPatternLabel,
} from "../../../convex/lib/patternDeriver";
import { moduleColor } from "../../lib/moduleColors";
import type { Module } from "../../lib/types";
import { useToast, errorMessage } from "../../data/toastContext";
import { cx } from "../../lib/cx";
import { Button } from "../ui/Button";
import { Badge, Card, SectionTitle } from "../ui/Feedback";
import { CheckIcon, RotateIcon } from "../icons";

export type SettingsEvent = {
  _id: string;
  title: string;
  source: "ical" | "manual";
  moduleId?: string;
  moduleName?: string;
};

type IgnoredTitle = {
  _id: string;
  title: string;
};

type ClassGroup = {
  key: string;
  title: string;
  eventIds: string[];
  count: number;
  moduleId: string | undefined;
  hasUncategorized: boolean;
  isMixed: boolean;
  isIgnored: boolean;
  sourceLabel: string;
};

type UndoAction = {
  moduleId: Id<"modules">;
  moduleName: string;
  classTitle: string;
  addedPattern: string | null;
  autoMatchedCount: number;
  previousEventAssignments: {
    eventId: Id<"timetableEvents">;
    previousModuleId?: Id<"modules">;
  }[];
  autoMatchedEventIds: Id<"timetableEvents">[];
  autoMatchedTodoIds: Id<"todos">[];
};

type FilterMode = "to-sort" | "all";

export function ClassCategoriser({
  modules,
  events,
}: {
  modules: Module[] | null | undefined;
  events: SettingsEvent[] | null | undefined;
}) {
  const ignored = useQuery(api.ignored.list) as IgnoredTitle[] | null | undefined;
  const assignEvent = useMutation(api.modules.assignEvent);
  const autoAssignAll = useMutation(api.modules.autoAssignAll);
  const categorizeEventsAndLearn = useMutation(
    api.modules.categorizeEventsAndLearn,
  );
  const undoCategorizeAndLearn = useMutation(
    api.modules.undoCategorizeAndLearn,
  );
  const { push } = useToast();

  const [filter, setFilter] = useState<FilterMode>("to-sort");
  const [autoAssigning, setAutoAssigning] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [lastAction, setLastAction] = useState<UndoAction | null>(null);

  const moduleById = useMemo(() => {
    const map = new Map<string, Module>();
    for (const mod of modules ?? []) {
      map.set(mod._id, mod);
    }
    return map;
  }, [modules]);

  const classGroups = useMemo<ClassGroup[]>(() => {
    if (!events) return [];
    const ignoredSet = new Set(
      (ignored ?? []).map((item) => item.title.trim().toLowerCase()),
    );

    const grouped = new Map<
      string,
      {
        title: string;
        eventIds: string[];
        moduleIds: Set<string | undefined>;
        sources: Set<"ical" | "manual">;
      }
    >();

    for (const event of events) {
      const key = event.title.trim().toLowerCase();
      let entry = grouped.get(key);
      if (!entry) {
        entry = {
          title: event.title.trim() || event.title,
          eventIds: [],
          moduleIds: new Set(),
          sources: new Set(),
        };
        grouped.set(key, entry);
      }
      entry.eventIds.push(event._id);
      entry.moduleIds.add(event.moduleId);
      entry.sources.add(event.source);
    }

    const result: ClassGroup[] = [];
    for (const [key, entry] of grouped) {
      const hasUncategorized = entry.moduleIds.has(undefined);
      const isMixed = entry.moduleIds.size > 1;
      const singleModuleId =
        entry.moduleIds.size === 1
          ? entry.moduleIds.values().next().value
          : undefined;
      const sourceLabel =
        entry.sources.size > 1
          ? "iCal + Manual"
          : entry.sources.has("ical")
            ? "iCal"
            : "Manual";
      result.push({
        key,
        title: entry.title,
        eventIds: entry.eventIds,
        count: entry.eventIds.length,
        moduleId: singleModuleId,
        hasUncategorized,
        isMixed,
        isIgnored: ignoredSet.has(key),
        sourceLabel,
      });
    }

    result.sort((a, b) => {
      if (a.hasUncategorized !== b.hasUncategorized) {
        return a.hasUncategorized ? -1 : 1;
      }
      return a.title.localeCompare(b.title);
    });
    return result;
  }, [events, ignored]);

  const toSortGroups = useMemo(
    () => classGroups.filter((g) => g.hasUncategorized && !g.isIgnored),
    [classGroups],
  );

  const visibleGroups = filter === "to-sort" ? toSortGroups : classGroups;

  const handleSort = async (group: ClassGroup, mod: Module) => {
    if (!events || busyKey) return;
    setBusyKey(group.key);
    try {
      const otherModuleTitles = events
        .filter((e) => e.moduleId && e.moduleId !== mod._id)
        .map((e) => e.title);
      const derived = deriveModulePattern(group.title, otherModuleTitles);

      const res = await categorizeEventsAndLearn({
        moduleId: mod._id as Id<"modules">,
        eventIds: group.eventIds as Id<"timetableEvents">[],
        learnedPattern: derived.pattern || undefined,
        autoApplyLearned: true,
      });

      const autoMatchedCount = res.autoMatchedEventIds.length;
      setLastAction({
        moduleId: mod._id as Id<"modules">,
        moduleName: mod.name,
        classTitle: group.title,
        addedPattern: res.addedPattern,
        autoMatchedCount,
        previousEventAssignments: res.previousEventAssignments,
        autoMatchedEventIds: res.autoMatchedEventIds,
        autoMatchedTodoIds: res.autoMatchedTodoIds,
      });

      const learnedSuffix = res.addedPattern
        ? ` · learned "${formatPatternLabel(res.addedPattern)}"`
        : "";
      const autoSuffix =
        autoMatchedCount > 0 ? ` (+${autoMatchedCount} more)` : "";
      push(`Sorted into ${mod.name}${learnedSuffix}${autoSuffix}`);
    } catch (err) {
      push(errorMessage(err, "Couldn't sort this class"), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleClear = async (group: ClassGroup) => {
    if (busyKey) return;
    setBusyKey(group.key);
    try {
      await Promise.all(
        group.eventIds.map((eventId) =>
          assignEvent({
            eventId: eventId as Id<"timetableEvents">,
            moduleId: undefined,
          }),
        ),
      );
      push(`Cleared module from "${group.title}"`);
    } catch (err) {
      push(errorMessage(err, "Couldn't clear module"), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleUndo = async () => {
    if (!lastAction || undoing) return;
    setUndoing(true);
    try {
      const seen = new Set<string>();
      const restoreEvents: {
        eventId: Id<"timetableEvents">;
        previousModuleId?: Id<"modules">;
      }[] = [];
      for (const prev of lastAction.previousEventAssignments) {
        if (seen.has(prev.eventId)) continue;
        seen.add(prev.eventId);
        restoreEvents.push(prev);
      }
      for (const eventId of lastAction.autoMatchedEventIds) {
        if (seen.has(eventId)) continue;
        seen.add(eventId);
        restoreEvents.push({ eventId, previousModuleId: undefined });
      }

      await undoCategorizeAndLearn({
        moduleId: lastAction.moduleId,
        removePattern: lastAction.addedPattern ?? undefined,
        restoreEvents,
        clearTodoIds: lastAction.autoMatchedTodoIds,
      });
      setLastAction(null);
      push("Undone");
    } catch (err) {
      push(errorMessage(err, "Couldn't undo last sort"), "error");
    } finally {
      setUndoing(false);
    }
  };

  const handleAutoDetect = async () => {
    setAutoAssigning(true);
    try {
      const result = await autoAssignAll({});
      push(
        result.assigned === 0
          ? "Everything already matched"
          : `Assigned ${result.assigned} item${result.assigned === 1 ? "" : "s"}`,
      );
    } catch (err) {
      push(errorMessage(err, "Auto-detect failed"), "error");
    } finally {
      setAutoAssigning(false);
    }
  };

  const activeUndo =
    lastAction && moduleById.has(lastAction.moduleId) ? lastAction : null;

  return (
    <Card>
      <SectionTitle
        right={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <div
              role="group"
              aria-label="Filter classes"
              className="flex rounded-lg bg-cream-100 p-0.5"
            >
              <button
                type="button"
                aria-pressed={filter === "to-sort"}
                onClick={() => setFilter("to-sort")}
                className={cx(
                  "rounded-md px-2.5 py-1 text-[10px] font-bold transition-all",
                  filter === "to-sort"
                    ? "bg-white text-stone-700 shadow-sm"
                    : "text-stone-400 hover:text-stone-600",
                )}
              >
                To sort ({toSortGroups.length})
              </button>
              <button
                type="button"
                aria-pressed={filter === "all"}
                onClick={() => setFilter("all")}
                className={cx(
                  "rounded-md px-2.5 py-1 text-[10px] font-bold transition-all",
                  filter === "all"
                    ? "bg-white text-stone-700 shadow-sm"
                    : "text-stone-400 hover:text-stone-600",
                )}
              >
                All classes ({classGroups.length})
              </button>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={autoAssigning || !(modules?.length)}
              onClick={() => void handleAutoDetect()}
            >
              {autoAssigning ? "Running…" : "Auto-detect"}
            </Button>
          </div>
        }
      >
        Sort your classes
      </SectionTitle>

      {activeUndo && (
        <div
          role="status"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-mint-200 bg-mint-50 px-3 py-2 text-xs text-stone-700"
        >
          <p className="min-w-0 flex-1 leading-snug">
            Sorted <span className="font-bold">"{activeUndo.classTitle}"</span>{" "}
            → <span className="font-bold">{activeUndo.moduleName}</span>
            {activeUndo.addedPattern && (
              <>
                {" "}
                · learned rule{" "}
                <span className="font-bold text-mint-600">
                  "{formatPatternLabel(activeUndo.addedPattern)}"
                </span>
              </>
            )}
            {activeUndo.autoMatchedCount > 0 && (
              <span className="text-stone-500">
                {" "}
                (+{activeUndo.autoMatchedCount} more{" "}
                {activeUndo.autoMatchedCount === 1 ? "class" : "classes"}{" "}
                auto-matched)
              </span>
            )}
          </p>
          <Button
            variant="secondary"
            size="sm"
            disabled={undoing}
            onClick={() => void handleUndo()}
          >
            <RotateIcon className="h-3 w-3" />
            {undoing ? "Undoing…" : "Undo"}
          </Button>
        </div>
      )}

      {events == null ? (
        <p className="text-xs text-stone-400">Loading…</p>
      ) : events.length === 0 ? (
        <p className="text-xs text-stone-400">
          No classes yet. Import a timetable or add events to sort them here.
        </p>
      ) : filter === "to-sort" && toSortGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-mint-200 bg-mint-50 px-4 py-6 text-center">
          <div className="mb-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-mint-100 text-mint-600">
            <CheckIcon className="h-4 w-4" />
          </div>
          <p className="text-sm font-bold text-stone-700">
            All classes sorted ✓
          </p>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="mt-1 text-xs font-bold text-mint-600 hover:underline"
          >
            View all classes ({classGroups.length})
          </button>
        </div>
      ) : (
        <div className="max-h-96 space-y-2 overflow-y-auto pr-0.5">
          {visibleGroups.map((group) => {
            const assignedModule = group.moduleId
              ? moduleById.get(group.moduleId)
              : undefined;
            const isBusy = busyKey === group.key;
            const hasAnyAssigned = Boolean(group.moduleId || group.isMixed);

            return (
              <div
                key={group.key}
                className="rounded-xl border border-cream-200 bg-cream-50 px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="min-w-0 flex-1 truncate text-sm font-bold text-stone-700">
                    {group.title}
                  </p>
                  {group.count > 1 && (
                    <Badge tone="neutral">×{group.count}</Badge>
                  )}
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    {group.sourceLabel}
                  </span>
                  {group.isIgnored && <Badge tone="amber">Ignored</Badge>}
                  {group.isMixed ? (
                    <Badge tone="amber">Mixed</Badge>
                  ) : (
                    assignedModule && (
                      <span
                        className="inline-flex items-center gap-1 rounded-md border border-cream-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-stone-600"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: moduleColor(
                              assignedModule.name,
                              assignedModule.color,
                            ),
                          }}
                        />
                        {assignedModule.name}
                      </span>
                    )
                  )}
                </div>

                {!modules || modules.length === 0 ? (
                  <p className="mt-1.5 text-xs text-stone-400">
                    Add modules above to sort this class with one click.
                  </p>
                ) : (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {modules.map((mod) => {
                      const dotColor = moduleColor(mod.name, mod.color);
                      const isActive =
                        !group.isMixed && group.moduleId === mod._id;
                      return (
                        <button
                          key={mod._id}
                          type="button"
                          disabled={isBusy}
                          aria-pressed={isActive}
                          onClick={() => void handleSort(group, mod)}
                          className={cx(
                            "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50",
                            isActive
                              ? "border-stone-400 bg-white text-stone-800 shadow-sm ring-1 ring-cream-300"
                              : "border-cream-200 bg-white text-stone-600 hover:border-stone-300 hover:bg-cream-100",
                          )}
                        >
                          <span
                            className="h-2.5 w-2.5 flex-shrink-0 rounded-full"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span>{mod.name}</span>
                        </button>
                      );
                    })}
                    {hasAnyAssigned && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleClear(group)}
                        className="rounded-lg px-2 py-1 text-[11px] font-bold text-stone-400 transition-colors hover:bg-cream-200 hover:text-stone-600 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
