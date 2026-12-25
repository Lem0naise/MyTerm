import { useEffect, useRef, useState } from "react";
import { cx } from "../../lib/cx";
import { formatCompactDuration } from "../../lib/duration";
import { safeLinkUrl } from "../../lib/linkify";
import type { PlannedWorkItem } from "../../lib/tasks";
import {
  CalendarIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  ExternalLinkIcon,
  PlayIcon,
  SunIcon,
} from "../icons";

export interface PlannedStepCardProps {
  item: PlannedWorkItem;
  moduleColorHex?: string;
  variant?: "full" | "compact";
  isToday?: boolean;
  onToggleDone: () => void;
  onOpenProject: () => void;
  onStartPomo?: () => void;
  onToggleMyDay?: () => void;
  onShiftDay?: (deltaDays: -1 | 1) => void;
  onChangeDate?: (nextDate: string | null) => void;
  onChangeStartTime?: (nextTime: string | null) => void;
}

const CONTROL_BUTTON =
  "inline-flex h-6 w-6 items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-cream-100 hover:text-stone-600";

const PANEL_BUTTON =
  "rounded-lg border border-cream-200 bg-white px-2 py-1 text-[10px] font-bold text-stone-500 transition-colors hover:border-stone-300 hover:bg-cream-50";

export function PlannedStepCard({
  item,
  moduleColorHex,
  variant = "full",
  isToday = false,
  onToggleDone,
  onOpenProject,
  onStartPomo,
  onToggleMyDay,
  onShiftDay,
  onChangeDate,
  onChangeStartTime,
}: PlannedStepCardProps) {
  const [openPicker, setOpenPicker] = useState<"time" | "date" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openPicker) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpenPicker(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenPicker(null);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openPicker]);

  const accent = moduleColorHex ?? "#98d9c2";
  const showShift = variant === "full" && Boolean(onShiftDay);
  const showTime = variant === "full" && Boolean(onChangeStartTime);
  const showDate = variant === "full" && Boolean(onChangeDate);
  const showMyDay = Boolean(onToggleMyDay) && isToday;
  const hasControls =
    Boolean(onStartPomo) || showMyDay || showShift || showTime || showDate;

  const safeLinks =
    variant === "full" && item.links
      ? item.links.reduce<Array<{ key: string; href: string; label: string }>>(
          (links, link, index) => {
            const href = safeLinkUrl(link.url);
            if (href) {
              links.push({
                key: `${href}-${index}`,
                href,
                label: link.label?.trim() || href,
              });
            }
            return links;
          },
          [],
        )
      : [];

  const estimate = item.estimateMinutes ?? 0;
  const effortLabel =
    estimate > 0
      ? item.spentMinutes > 0
        ? `${formatCompactDuration(item.spentMinutes)} / ${formatCompactDuration(estimate)}`
        : formatCompactDuration(estimate)
      : item.spentMinutes > 0
        ? formatCompactDuration(item.spentMinutes)
        : null;

  const closePicker = () => setOpenPicker(null);

  return (
    <div
      ref={rootRef}
      className={cx(
        "relative rounded-xl border shadow-sm transition-all",
        variant === "compact" ? "px-2.5 py-2" : "p-3",
        item.done
          ? "border-cream-200 bg-stone-50/70 opacity-70"
          : "border-cream-200 bg-white hover:border-cream-300",
      )}
      style={{ borderLeft: `3px solid ${accent}` }}
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={() => {
            closePicker();
            onToggleDone();
          }}
          aria-label={item.done ? "Mark as not done" : "Mark as done"}
          aria-pressed={item.done}
          className={cx(
            "mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border transition-colors",
            item.done
              ? "border-mint-500 bg-mint-500"
              : "border-stone-300 bg-white hover:border-mint-400",
          )}
        >
          {item.done && <CheckIcon className="h-2.5 w-2.5 text-white" />}
        </button>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              closePicker();
              onOpenProject();
            }}
            className="block w-full text-left"
          >
            {(item.kind === "subtask" && item.parentTitle) || item.moduleName ? (
              <span className="mb-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
                {item.kind === "subtask" && item.parentTitle && (
                  <span className="min-w-0 truncate text-[10px] font-bold text-stone-400">
                    {item.parentTitle}
                  </span>
                )}
                {item.moduleName && (
                  <span className="max-w-[110px] flex-shrink-0 truncate rounded bg-lavender-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-lavender-600">
                    {item.moduleName}
                  </span>
                )}
              </span>
            ) : null}

            <span
              className={cx(
                "block break-words text-sm font-semibold leading-snug",
                item.done ? "text-stone-400 line-through" : "text-stone-700",
              )}
            >
              {item.title}
            </span>

            {(item.plannedStartTime ||
              effortLabel ||
              (item.inMyDay && !item.done)) && (
              <span className="mt-1 flex flex-wrap items-center gap-1">
                {item.plannedStartTime && (
                  <span className="inline-flex items-center gap-1 rounded bg-mint-100 px-1.5 py-0.5 text-[10px] font-bold text-mint-600">
                    <ClockIcon className="h-3 w-3" />
                    {item.plannedStartTime}
                  </span>
                )}
                {effortLabel && (
                  <span className="rounded bg-cream-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-500">
                    {effortLabel}
                  </span>
                )}
                {item.inMyDay && !item.done && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                    <SunIcon filled className="h-3 w-3" />
                    My Day
                  </span>
                )}
              </span>
            )}
          </button>

          {variant === "full" && safeLinks.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {safeLinks.map((link) => (
                <a
                  key={link.key}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => event.stopPropagation()}
                  className="inline-flex max-w-full items-center gap-1 rounded-md bg-lavender-50 px-1.5 py-0.5 text-[10px] font-bold text-lavender-600 transition-colors hover:bg-lavender-100"
                >
                  <span className="truncate">{link.label}</span>
                  <ExternalLinkIcon className="h-3 w-3 flex-shrink-0" />
                </a>
              ))}
            </div>
          )}
        </div>

        {!item.done && hasControls && (
          <div className="flex flex-shrink-0 flex-wrap items-center justify-end gap-0.5">
            {showShift && onShiftDay && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    closePicker();
                    onShiftDay(-1);
                  }}
                  title="Move to previous day"
                  aria-label="Move to previous day"
                  className={CONTROL_BUTTON}
                >
                  <ChevronLeftIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closePicker();
                    onShiftDay(1);
                  }}
                  title="Move to next day"
                  aria-label="Move to next day"
                  className={CONTROL_BUTTON}
                >
                  <ChevronRightIcon className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            {showTime && onChangeStartTime && (
              <button
                type="button"
                onClick={() =>
                  setOpenPicker((current) =>
                    current === "time" ? null : "time",
                  )
                }
                title={
                  item.plannedStartTime ? "Edit start time" : "Set start time"
                }
                aria-label={
                  item.plannedStartTime ? "Edit start time" : "Set start time"
                }
                aria-expanded={openPicker === "time"}
                className={cx(
                  CONTROL_BUTTON,
                  item.plannedStartTime &&
                    "bg-mint-100 text-mint-600 hover:bg-mint-200 hover:text-mint-600",
                )}
              >
                <ClockIcon className="h-3.5 w-3.5" />
              </button>
            )}

            {showDate && onChangeDate && (
              <button
                type="button"
                onClick={() =>
                  setOpenPicker((current) =>
                    current === "date" ? null : "date",
                  )
                }
                title="Change planned date"
                aria-label="Change planned date"
                aria-expanded={openPicker === "date"}
                className={cx(
                  CONTROL_BUTTON,
                  openPicker === "date" && "bg-cream-100 text-stone-600",
                )}
              >
                <CalendarIcon className="h-3.5 w-3.5" />
              </button>
            )}

            {showMyDay && onToggleMyDay && (
              <button
                type="button"
                onClick={() => {
                  closePicker();
                  onToggleMyDay();
                }}
                title={item.inMyDay ? "Remove from My Day" : "Add to My Day"}
                aria-label={
                  item.inMyDay ? "Remove from My Day" : "Add to My Day"
                }
                aria-pressed={item.inMyDay}
                className={cx(
                  CONTROL_BUTTON,
                  "text-amber-500 hover:bg-amber-50",
                  item.inMyDay &&
                    "bg-amber-100 text-amber-600 hover:bg-amber-200 hover:text-amber-600",
                )}
              >
                <SunIcon filled={item.inMyDay} className="h-3.5 w-3.5" />
              </button>
            )}

            {onStartPomo && (
              <button
                type="button"
                onClick={() => {
                  closePicker();
                  onStartPomo();
                }}
                title="Start focus"
                aria-label="Start focus"
                className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-rose-50 text-rose-500 transition-colors hover:bg-rose-100"
              >
                <PlayIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {openPicker === "time" && onChangeStartTime && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-cream-100 pt-2">
          <input
            type="time"
            aria-label="Planned start time"
            value={item.plannedStartTime ?? ""}
            onChange={(event) => onChangeStartTime(event.target.value || null)}
            className="rounded-lg border border-cream-200 bg-cream-50 px-2 py-1 text-xs font-bold text-stone-700 focus:border-rose-300 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              onChangeStartTime(null);
              setOpenPicker(null);
            }}
            className={PANEL_BUTTON}
          >
            Clear time
          </button>
          <button
            type="button"
            onClick={() => setOpenPicker(null)}
            className={PANEL_BUTTON}
          >
            Done
          </button>
        </div>
      )}

      {openPicker === "date" && onChangeDate && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-cream-100 pt-2">
          <input
            type="date"
            aria-label="Planned date"
            value={item.date}
            onChange={(event) => onChangeDate(event.target.value || null)}
            className="rounded-lg border border-cream-200 bg-cream-50 px-2 py-1 text-xs font-bold text-stone-700 focus:border-rose-300 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              onChangeDate(null);
              setOpenPicker(null);
            }}
            className={PANEL_BUTTON}
          >
            Unschedule
          </button>
          <button
            type="button"
            onClick={() => setOpenPicker(null)}
            className={PANEL_BUTTON}
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}
