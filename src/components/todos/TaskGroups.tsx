import type { ReactNode } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  effectiveCategory,
  groupByCategory,
  groupByDate,
  groupByModule,
  type GroupBy,
} from "../../lib/tasks";
import { moduleColor } from "../../lib/moduleColors";
import type { Module, Todo } from "../../lib/types";
import { groupKey, useGroupCollapse } from "../../hooks/useGroupCollapse";
import { SunIcon } from "../icons";
import { CollapsibleGroup } from "./GroupSection";

export type RowOptions = { isCatchup?: boolean; sortable?: boolean };
export type RowRenderer = (todo: Todo, options?: RowOptions) => ReactNode;

function useTodoSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
}

function reorderUpdates(items: Todo[]) {
  return items.map((todo, index) => ({ id: todo._id, manualOrder: index }));
}

export function MyDaySection({
  items,
  today,
  renderRow,
  onReorder,
  onClear,
}: {
  items: Todo[];
  today: string;
  renderRow: RowRenderer;
  onReorder: (updates: { id: string; focusOrder: number }[]) => void;
  onClear: () => void;
}) {
  const sensors = useTodoSensors();
  if (items.length === 0) return null;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = items.findIndex((todo) => todo._id === active.id);
    const newIndex = items.findIndex((todo) => todo._id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const next = arrayMove(items, oldIndex, newIndex);
    onReorder(next.map((todo, index) => ({ id: todo._id, focusOrder: index })));
  };

  return (
    <section className="mb-4">
      <div className="overflow-hidden rounded-2xl border border-amber-200 bg-amber-50/40">
        <div className="flex items-center gap-2 border-b border-amber-100 px-3 py-2">
          <SunIcon filled className="h-4 w-4 text-amber-500" />
          <h2 className="font-hand text-2xl leading-none text-amber-700">my day</h2>
          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
            {items.length}
          </span>
          <span className="ml-auto text-[10px] font-bold text-amber-600/70">
            focus for {today}
          </span>
          <button
            type="button"
            onClick={onClear}
            className="rounded px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 transition-colors hover:bg-amber-100 hover:text-amber-700"
          >
            Clear
          </button>
        </div>
        <div className="space-y-1 p-2">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={items.map((todo) => todo._id)}
              strategy={verticalListSortingStrategy}
            >
              {items.map((todo) =>
                renderRow(todo, {
                  isCatchup: effectiveCategory(todo) === "lecture_catchup",
                  sortable: true,
                }),
              )}
            </SortableContext>
          </DndContext>
        </div>
      </div>
    </section>
  );
}

export function TaskGroups({
  groupBy,
  items,
  modules,
  renderRow,
  onReorder,
  manualSort,
}: {
  groupBy: GroupBy;
  items: Todo[];
  modules: Module[];
  renderRow: RowRenderer;
  onReorder: (updates: { id: string; manualOrder: number }[]) => void;
  manualSort: boolean;
}) {
  const sensors = useTodoSensors();
  const collapse = useGroupCollapse();

  const handleDragEnd = (list: Todo[]) => (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = list.findIndex((todo) => todo._id === active.id);
    const newIndex = list.findIndex((todo) => todo._id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    onReorder(reorderUpdates(arrayMove(list, oldIndex, newIndex)));
  };

  if (groupBy === "category") {
    const groups = groupByCategory(items, modules);
    if (groups.length === 0) return null;
    return (
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
        {groups.map((group) => {
          const key = groupKey.category(group.category);
          const open = !collapse.isCollapsed(key);
          const isCatchup = group.category === "lecture_catchup";
          return (
            <CollapsibleGroup
              key={group.category}
              label={group.meta.label}
              count={group.items.length}
              open={open}
              onToggle={() => collapse.setCollapsed(key, open)}
              className="flex min-h-0 flex-col rounded-xl border border-cream-200 bg-white/60"
              headerClassName="flex-shrink-0 border-b border-cream-100 px-3 py-2"
              bodyClassName="min-h-0 flex-1 space-y-1 overflow-y-auto p-2"
              labelClassName={`text-2xl font-bold uppercase font-hand ${group.meta.color}`}
              countClassName={`${group.meta.color} ${group.meta.bg}`}
            >
              {isCatchup ? (
                <div className="space-y-2">
                  {group.moduleGroups.map((moduleGroup) => {
                    const moduleKey = groupKey.module(moduleGroup.name);
                    const moduleOpen = !collapse.isCollapsed(moduleKey);
                    const color = moduleColor(moduleGroup.name, moduleGroup.color);
                    return (
                      <CollapsibleGroup
                        key={moduleGroup.name}
                        label={moduleGroup.name}
                        count={moduleGroup.items.length}
                        open={moduleOpen}
                        onToggle={() => collapse.setCollapsed(moduleKey, moduleOpen)}
                        className="pl-2"
                        style={{ borderLeft: `3px solid ${color}` }}
                        labelClassName="text-lg font-bold font-hand text-lavender-600"
                        countClassName="bg-lavender-100 text-lavender-500"
                        bodyClassName="space-y-1"
                      >
                        {moduleGroup.items.map((todo) =>
                          renderRow(todo, { isCatchup: true, sortable: false }),
                        )}
                      </CollapsibleGroup>
                    );
                  })}
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd(group.items)}
                >
                  <SortableContext
                    items={group.items.map((todo) => todo._id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {group.items.map((todo) =>
                      renderRow(todo, { sortable: manualSort }),
                    )}
                  </SortableContext>
                </DndContext>
              )}
            </CollapsibleGroup>
          );
        })}
      </div>
    );
  }

  if (groupBy === "module") {
    const groups = groupByModule(items, modules);
    return (
      <div className="space-y-4">
        {groups.map((group) => {
          const key = groupKey.module(group.name);
          const open = !collapse.isCollapsed(key);
          return (
            <CollapsibleGroup
              key={group.name}
              label={group.name}
              count={group.items.length}
              open={open}
              onToggle={() => collapse.setCollapsed(key, open)}
              className="pl-3"
              style={{ borderLeft: `3px solid ${moduleColor(group.name, group.color)}` }}
              labelClassName="text-2xl font-bold font-hand text-lavender-500"
              countClassName="bg-lavender-100 text-lavender-500"
              bodyClassName="space-y-1"
            >
              {group.items.map((todo) => renderRow(todo, { sortable: false }))}
            </CollapsibleGroup>
          );
        })}
      </div>
    );
  }

  if (groupBy === "date") {
    const groups = groupByDate(items);
    return (
      <div className="space-y-4">
        {groups.map((group) => {
          const key = groupKey.date(group.key);
          const open = !collapse.isCollapsed(key, group.defaultCollapsed);
          return (
            <CollapsibleGroup
              key={group.key}
              label={group.label}
              count={group.items.length}
              open={open}
              onToggle={() => collapse.setCollapsed(key, open)}
              className="pl-3"
              style={{ borderLeft: `3px solid ${group.accentColor}` }}
              labelClassName={`text-2xl font-bold font-hand ${group.labelClassName}`}
              countClassName={group.countClassName}
              bodyClassName="space-y-1"
            >
              {group.items.map((todo) => renderRow(todo, { sortable: false }))}
            </CollapsibleGroup>
          );
        })}
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd(items)}
    >
      <SortableContext
        items={items.map((todo) => todo._id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-1">
          {items.map((todo) => renderRow(todo, { sortable: manualSort }))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
