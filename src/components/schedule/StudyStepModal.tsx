import { useState } from "react";
import { cx } from "../../lib/cx";
import { addDaysLocal } from "../../lib/date";
import { formatCompactDuration } from "../../lib/duration";
import { safeLinkUrl } from "../../lib/linkify";
import { formatShortDate, type PlannedWorkItem } from "../../lib/tasks";
import {
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  PlayIcon,
  SunIcon,
} from "../icons";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Feedback";
import { Field, TextInput } from "../ui/Field";
import { Linkify } from "../ui/Linkify";
import { Modal } from "../ui/Modal";

export interface StudyStepModalProps {
  item: PlannedWorkItem;
  today: string;
  moduleColorHex?: string;
  onClose: () => void;
  onToggleDone: () => void;
  onOpenProject: () => void;
  onStartPomo?: () => void;
  onToggleMyDay?: () => void;
  onUpdateSchedule: (patch: {
    plannedDate?: string | null;
    plannedStartTime?: string | null;
  }) => void;
}

const QUICK_DATE_BUTTON =
  "rounded-lg border border-cream-200 bg-white px-2 py-1 text-[10px] font-bold text-stone-500 transition-colors hover:border-stone-300 hover:bg-cream-50 disabled:cursor-not-allowed disabled:opacity-40";

export function StudyStepModal({
  item,
  today,
  moduleColorHex,
  onClose,
  onToggleDone,
  onOpenProject,
  onStartPomo,
  onToggleMyDay,
  onUpdateSchedule,
}: StudyStepModalProps) {
  const [plannedDate, setPlannedDate] = useState(item.date);
  const [plannedStartTime, setPlannedStartTime] = useState(
    item.plannedStartTime ?? "",
  );
  const scheduleSourceKey = `${item.key}|${item.date}|${item.plannedStartTime ?? ""}`;
  const [prevSourceKey, setPrevSourceKey] = useState(scheduleSourceKey);

  if (scheduleSourceKey !== prevSourceKey) {
    setPrevSourceKey(scheduleSourceKey);
    setPlannedDate(item.date);
    setPlannedStartTime(item.plannedStartTime ?? "");
  }

  const accent = moduleColorHex ?? "#98d9c2";
  const estimate = item.estimateMinutes ?? 0;
  const hasEstimate = estimate > 0;
  const effortLabel = hasEstimate
    ? `${formatCompactDuration(item.spentMinutes)} / ${formatCompactDuration(estimate)}`
    : item.spentMinutes > 0
      ? formatCompactDuration(item.spentMinutes)
      : "No estimate";
  const percent = item.done
    ? 100
    : hasEstimate
      ? Math.min(100, Math.round((item.spentMinutes / estimate) * 100))
      : 0;

  const resourceLinks = (item.links ?? []).reduce<
    Array<{ key: string; href: string; label: string }>
  >((links, link, index) => {
    const href = safeLinkUrl(link.url);
    if (href) {
      links.push({
        key: `${href}-${index}`,
        href,
        label: link.label?.trim() || href,
      });
    }
    return links;
  }, []);

  const tomorrow = addDaysLocal(today, 1);
  const nextDay = addDaysLocal(plannedDate || today, 1);
  const notes = item.notes?.trim() ? item.notes : null;

  const saveSchedule = () => {
    onUpdateSchedule({
      plannedDate: plannedDate || null,
      plannedStartTime: plannedDate ? plannedStartTime || null : null,
    });
    onClose();
  };

  return (
    <Modal
      onClose={onClose}
      title={item.parentTitle || item.title}
      size="md"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            variant={item.done ? "secondary" : "mint"}
            size="sm"
            onClick={onToggleDone}
          >
            <CheckIcon className="h-3 w-3" />
            {item.done ? "Reopen" : "Mark done"}
          </Button>
          {onStartPomo && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onStartPomo();
                onClose();
              }}
            >
              <PlayIcon className="h-3 w-3" />
              Start focus
            </Button>
          )}
          {onToggleMyDay && !item.done && (
            <Button
              variant={item.inMyDay ? "amber" : "secondary"}
              size="sm"
              onClick={onToggleMyDay}
            >
              <SunIcon filled={item.inMyDay} className="h-3 w-3" />
              {item.inMyDay ? "Remove from My Day" : "Add to My Day"}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onOpenProject();
              onClose();
            }}
          >
            Open project
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div
          className="rounded-xl border border-cream-200 bg-white p-3.5 shadow-sm"
          style={{ borderLeft: `3px solid ${accent}` }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {item.parentTitle && (
              <span className="min-w-0 truncate text-[10px] font-bold text-stone-400">
                {item.parentTitle}
              </span>
            )}
            {item.moduleName && (
              <Badge tone="lavender" className="max-w-[140px] truncate">
                {item.moduleName}
              </Badge>
            )}
            <Badge tone={item.done ? "mint" : "neutral"}>
              {item.done ? "Done" : "Not done"}
            </Badge>
            {item.inMyDay && !item.done && <Badge tone="amber">My Day</Badge>}
          </div>

          <p
            className={cx(
              "mt-1 break-words text-base font-semibold leading-snug",
              item.done ? "text-stone-400 line-through" : "text-stone-700",
            )}
          >
            {item.title}
          </p>

          {(item.date || item.plannedStartTime) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-stone-500">
              {item.date && (
                <span className="inline-flex items-center gap-1">
                  <CalendarIcon className="h-3.5 w-3.5" />
                  {formatShortDate(item.date)}
                </span>
              )}
              {item.plannedStartTime && (
                <span className="inline-flex items-center gap-1 rounded bg-mint-100 px-1.5 py-0.5 text-mint-600">
                  <ClockIcon className="h-3 w-3" />
                  {item.plannedStartTime}
                </span>
              )}
            </div>
          )}

          <div className="mt-3">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
              <span className="text-stone-500">{effortLabel}</span>
              {(hasEstimate || item.done) && (
                <span className="text-mint-600">{percent}%</span>
              )}
            </div>
            {(hasEstimate || item.done) && (
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-cream-200">
                <div
                  className="h-full rounded-full bg-mint-400 transition-all"
                  style={{ width: `${percent}%` }}
                />
              </div>
            )}
          </div>
        </div>

        {notes && (
          <div className="rounded-xl bg-cream-50 px-3 py-2">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Notes
            </p>
            <p className="whitespace-pre-wrap text-xs leading-relaxed text-stone-600">
              <Linkify text={notes} />
            </p>
          </div>
        )}

        {resourceLinks.length > 0 && (
          <div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Resources
            </p>
            <div className="flex flex-wrap gap-1.5">
              {resourceLinks.map((link) => (
                <a
                  key={link.key}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1 rounded-lg border border-lavender-100 bg-lavender-50 px-2 py-1 text-xs font-bold text-lavender-600 transition-colors hover:bg-lavender-100"
                >
                  <span className="truncate">{link.label}</span>
                  <ExternalLinkIcon className="h-3 w-3 flex-shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}

        {item.kind === "subtask" && (
          <div className="space-y-2.5 rounded-xl border border-cream-200 bg-cream-50/60 p-3">
            <h3 className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Schedule
            </h3>

            <div className="flex flex-wrap items-end gap-3">
              <Field label="Planned date" className="min-w-[150px] flex-1">
                <TextInput
                  type="date"
                  value={plannedDate}
                  onChange={(event) => setPlannedDate(event.target.value)}
                />
              </Field>
              <Field label="Time block (optional)" className="w-36">
                <TextInput
                  type="time"
                  value={plannedStartTime}
                  disabled={!plannedDate}
                  onChange={(event) => setPlannedStartTime(event.target.value)}
                  className={!plannedDate ? "opacity-50" : undefined}
                />
              </Field>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlannedDate(today)}
                className={cx(
                  QUICK_DATE_BUTTON,
                  plannedDate === today &&
                    "border-mint-300 bg-mint-50 text-mint-600",
                )}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setPlannedDate(tomorrow)}
                className={cx(
                  QUICK_DATE_BUTTON,
                  plannedDate === tomorrow &&
                    "border-mint-300 bg-mint-50 text-mint-600",
                )}
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() => setPlannedDate(nextDay)}
                className={QUICK_DATE_BUTTON}
              >
                +1d
              </button>
              <button
                type="button"
                onClick={() => setPlannedDate("")}
                className={cx(
                  QUICK_DATE_BUTTON,
                  !plannedDate && "border-mint-300 bg-mint-50 text-mint-600",
                )}
              >
                Unschedule
              </button>
              <span
                className="mx-0.5 h-4 w-px bg-cream-200"
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={() => setPlannedStartTime("")}
                disabled={!plannedStartTime}
                className={QUICK_DATE_BUTTON}
              >
                Clear time
              </button>
            </div>

            <div className="flex justify-end">
              <Button variant="mint" size="sm" onClick={saveSchedule}>
                Save schedule
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
