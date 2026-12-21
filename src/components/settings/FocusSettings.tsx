import { useState } from "react";
import {
  updatePomoSettings,
  updatePreferences,
  usePreferences,
} from "../../data/preferencesStore";
import { useExams } from "../../data/useExams";
import { usePlanning } from "../../data/usePlanning";
import { usePomoSessions } from "../../data/usePomoSessions";
import { useToast } from "../../data/toastContext";
import { useGuest } from "../../hooks/useGuestMode";
import { useConfirm } from "../ui/confirmContext";
import { Button } from "../ui/Button";
import { Card, SectionTitle } from "../ui/Feedback";
import { Field, TextInput } from "../ui/Field";
import { ExamsCard } from "./ExamManager";
import { cx } from "../../lib/cx";
import { normalizeSettings } from "../../lib/pomo";
import { formatShortDate } from "../../lib/tasks";
import { playChime, unlockAudio } from "../pomo/sound";
import {
  getNotificationPermission,
  requestNotificationPermission,
  type NotificationState,
} from "../pomo/notifications";

const DEFAULT_BUDGET_PRESETS: { label: string; minutes: number | null }[] = [
  { label: "1h", minutes: 60 },
  { label: "1.5h", minutes: 90 },
  { label: "2h", minutes: 120 },
  { label: "3h", minutes: 180 },
  { label: "4h", minutes: 240 },
  { label: "No default", minutes: null },
];

function newRangeId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2, 10);
}

export function FocusSettings() {
  const { isGuest } = useGuest();
  const { exams, actions: examActions } = useExams();
  const prefs = usePreferences();
  const { planning, actions: planningActions } = usePlanning();
  const { push } = useToast();
  const confirm = useConfirm();
  const { sessions, clearAll } = usePomoSessions();
  const [work, setWork] = useState(String(prefs.pomo.work));
  const [shortBreak, setShortBreak] = useState(String(prefs.pomo.shortBreak));
  const [longBreak, setLongBreak] = useState(String(prefs.pomo.longBreak));
  const [prevPrefsKey, setPrevPrefsKey] = useState(
    `${prefs.pomo.work}:${prefs.pomo.shortBreak}:${prefs.pomo.longBreak}`,
  );
  const [defaultBudget, setDefaultBudget] = useState(
    planning.defaultDailyBudgetMinutes
      ? String(planning.defaultDailyBudgetMinutes)
      : "",
  );
  const [prevRemoteBudget, setPrevRemoteBudget] = useState(
    planning.defaultDailyBudgetMinutes,
  );
  const [blockLabel, setBlockLabel] = useState("");
  const [blockStart, setBlockStart] = useState("");
  const [blockEnd, setBlockEnd] = useState("");
  const [blockError, setBlockError] = useState("");
  const [notifState, setNotifState] = useState<NotificationState>(
    getNotificationPermission,
  );

  // Sync local inputs if preferences changed in another tab.
  const currentPrefsKey = `${prefs.pomo.work}:${prefs.pomo.shortBreak}:${prefs.pomo.longBreak}`;
  if (currentPrefsKey !== prevPrefsKey) {
    setPrevPrefsKey(currentPrefsKey);
    setWork(String(prefs.pomo.work));
    setShortBreak(String(prefs.pomo.shortBreak));
    setLongBreak(String(prefs.pomo.longBreak));
  }

  if (planning.defaultDailyBudgetMinutes !== prevRemoteBudget) {
    setPrevRemoteBudget(planning.defaultDailyBudgetMinutes);
    setDefaultBudget(
      planning.defaultDailyBudgetMinutes
        ? String(planning.defaultDailyBudgetMinutes)
        : "",
    );
  }

  const parsedBudget = Number(defaultBudget);
  const validBudgetMinutes =
    defaultBudget.trim() !== "" &&
    Number.isFinite(parsedBudget) &&
    parsedBudget > 0
      ? Math.round(parsedBudget)
      : null;
  const pomoWork = prefs.pomo.work > 0 ? prefs.pomo.work : 25;
  const equivPomos =
    validBudgetMinutes !== null
      ? Number((validBudgetMinutes / pomoWork).toFixed(1))
      : null;

  const saveDefaultBudget = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const ok = await planningActions.update({
      defaultDailyBudgetMinutes: validBudgetMinutes,
    });
    if (ok) {
      push(
        validBudgetMinutes !== null
          ? `Default daily budget set to ${validBudgetMinutes} min`
          : "Default daily budget cleared",
      );
    }
  };

  const applyBudgetPreset = async (minutes: number | null) => {
    setDefaultBudget(minutes ? String(minutes) : "");
    const ok = await planningActions.update({
      defaultDailyBudgetMinutes: minutes,
    });
    if (ok) {
      push(
        minutes !== null
          ? `Default daily budget set to ${minutes} min`
          : "Default daily budget cleared",
      );
    }
  };

  const sortedBlockedRanges = [...planning.blockedRanges].sort(
    (a, b) =>
      a.startDate.localeCompare(b.startDate) ||
      a.endDate.localeCompare(b.endDate),
  );

  const handleAddBlockedRange = async (event: React.FormEvent) => {
    event.preventDefault();
    const label = blockLabel.trim();
    if (!label) {
      setBlockError("Add a label for this blocked range.");
      return;
    }
    if (!blockStart || !blockEnd) {
      setBlockError("Choose both a start and end date.");
      return;
    }
    if (blockStart > blockEnd) {
      setBlockError("Start date must be on or before end date.");
      return;
    }
    setBlockError("");
    const ok = await planningActions.upsertBlockedRange({
      id: newRangeId(),
      label,
      startDate: blockStart,
      endDate: blockEnd,
    });
    if (ok) {
      setBlockLabel("");
      setBlockStart("");
      setBlockEnd("");
      push("Blocked range added");
    }
  };

  const save = (event?: React.FormEvent) => {
    event?.preventDefault();
    const next = normalizeSettings({
      work: Number(work),
      shortBreak: Number(shortBreak),
      longBreak: Number(longBreak),
    });
    updatePomoSettings(next);
    setWork(String(next.work));
    setShortBreak(String(next.shortBreak));
    setLongBreak(String(next.longBreak));
    push("Focus settings saved");
  };

  const handleEnableNotifications = async () => {
    const next = await requestNotificationPermission();
    setNotifState(next);
    if (next === "granted") {
      push("Desktop notifications enabled", "success");
    } else if (next === "denied") {
      push("Notifications blocked in browser settings", "info");
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>Session lengths</SectionTitle>
        <p className="mb-3 text-xs leading-relaxed text-stone-400">
          These are the defaults for new focus cycles and the break buttons.
        </p>
        <form onSubmit={save}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Work (minutes)">
              <TextInput
                type="number"
                min={1}
                max={180}
                value={work}
                onChange={(event) => setWork(event.target.value)}
              />
            </Field>
            <Field label="Short break">
              <TextInput
                type="number"
                min={1}
                max={60}
                value={shortBreak}
                onChange={(event) => setShortBreak(event.target.value)}
              />
            </Field>
            <Field label="Long break">
              <TextInput
                type="number"
                min={1}
                max={120}
                value={longBreak}
                onChange={(event) => setLongBreak(event.target.value)}
              />
            </Field>
          </div>
          <p className="mt-2 text-xs text-stone-400">
            Today&apos;s focus goal is set on the Focus page and resets each day.
          </p>
          <div className="mt-3 flex justify-end">
            <Button type="submit" variant="primary">
              Save defaults
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <SectionTitle>Daily budget &amp; schedule</SectionTitle>
        <div className="space-y-4">
          <form onSubmit={(event) => void saveDefaultBudget(event)} className="space-y-2.5">
            <div>
              <p className="text-xs font-bold text-stone-600">
                Default daily study budget
              </p>
              <p className="text-[11px] text-stone-400">
                Used for My Day capacity and auto-rescheduling when a day has no override.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_BUDGET_PRESETS.map((preset) => {
                const active =
                  (preset.minutes === null &&
                    planning.defaultDailyBudgetMinutes === null) ||
                  (preset.minutes !== null &&
                    planning.defaultDailyBudgetMinutes === preset.minutes);
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => void applyBudgetPreset(preset.minutes)}
                    className={cx(
                      "rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors",
                      active
                        ? "bg-rose-400 text-white shadow-sm"
                        : "bg-cream-100 text-stone-500 hover:bg-cream-200 hover:text-stone-700",
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Minutes per day" className="w-36">
                <TextInput
                  type="number"
                  min={0}
                  max={960}
                  step={15}
                  placeholder="No default"
                  value={defaultBudget}
                  onChange={(event) => setDefaultBudget(event.target.value)}
                />
              </Field>
              <Button type="submit" variant="primary">
                Save
              </Button>
              {equivPomos !== null && (
                <span className="pb-2 text-xs font-semibold text-stone-400">
                  = {equivPomos} × {pomoWork}m pomos
                </span>
              )}
            </div>
          </form>

          <div className="border-t border-cream-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-stone-600">
                  Auto-fill planned steps into My Day
                </p>
                <p className="text-[11px] text-stone-400">
                  Automatically show steps whose planned date is today.
                </p>
              </div>
              <Button
                variant={planning.autoFillPlannedToMyDay ? "mint" : "ghost"}
                size="sm"
                aria-pressed={planning.autoFillPlannedToMyDay}
                onClick={() =>
                  void planningActions.update({
                    autoFillPlannedToMyDay: !planning.autoFillPlannedToMyDay,
                  })
                }
              >
                {planning.autoFillPlannedToMyDay ? "On" : "Off"}
              </Button>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-cream-100 pt-3">
            <div>
              <p className="text-xs font-bold text-stone-600">
                Blocked days / blackout ranges
              </p>
              <p className="text-[11px] text-stone-400">
                Exam blocks, travel, or rest days skipped by auto-rescheduling and countdowns.
              </p>
            </div>

            {sortedBlockedRanges.length > 0 ? (
              <div className="space-y-1.5">
                {sortedBlockedRanges.map((range) => {
                  const dateText =
                    range.startDate === range.endDate
                      ? formatShortDate(range.startDate)
                      : `${formatShortDate(range.startDate)} – ${formatShortDate(range.endDate)}`;
                  return (
                    <div
                      key={range.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-lavender-100 bg-lavender-50/60 px-3 py-2 text-xs"
                    >
                      <span className="min-w-0 truncate font-semibold text-lavender-800">
                        {dateText} · {range.label}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex-shrink-0 text-rose-500 hover:bg-rose-50 hover:text-rose-600"
                        onClick={() => void planningActions.removeBlockedRange(range.id)}
                      >
                        Remove
                      </Button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs font-medium text-stone-400">
                No blocked ranges added yet.
              </p>
            )}

            <form
              onSubmit={(event) => void handleAddBlockedRange(event)}
              className="grid grid-cols-1 gap-2 rounded-xl border border-dashed border-cream-300 bg-cream-50/60 p-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end"
            >
              <Field label="Label">
                <TextInput
                  type="text"
                  value={blockLabel}
                  onChange={(event) => {
                    setBlockLabel(event.target.value);
                    if (blockError) setBlockError("");
                  }}
                  placeholder="e.g. EML exam block"
                />
              </Field>
              <Field label="Start">
                <TextInput
                  type="date"
                  value={blockStart}
                  onChange={(event) => {
                    setBlockStart(event.target.value);
                    if (blockError) setBlockError("");
                  }}
                />
              </Field>
              <Field label="End">
                <TextInput
                  type="date"
                  value={blockEnd}
                  onChange={(event) => {
                    setBlockEnd(event.target.value);
                    if (blockError) setBlockError("");
                  }}
                />
              </Field>
              <Button type="submit" variant="secondary" className="h-[38px]">
                Add
              </Button>
              {blockError && (
                <p className="text-[11px] font-bold text-rose-500 sm:col-span-4">
                  {blockError}
                </p>
              )}
            </form>
          </div>
        </div>
      </Card>

      {isGuest && (
        <ExamsCard
          title="Exams"
          emptyMessage="No exams yet. Add upcoming exams to see countdowns and revision pace."
          addButtonLabel="+ Add exam"
          exams={exams}
          onCreate={examActions.create}
          onUpdate={examActions.update}
          onRemove={examActions.remove}
        />
      )}

      <Card>
        <SectionTitle>Sounds &amp; alerts</SectionTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={prefs.splashSound ? "secondary" : "ghost"}
            aria-pressed={prefs.splashSound}
            onClick={() => updatePreferences({ splashSound: !prefs.splashSound })}
          >
            {prefs.splashSound ? "Sound on" : "Sound off"}
          </Button>
          {prefs.splashSound && (
            <Button
              variant="ghost"
              onClick={() => {
                unlockAudio();
                playChime({ repeats: 1, respectPreference: false });
              }}
            >
              Preview
            </Button>
          )}
          {notifState !== "unsupported" && (
            <Button
              variant={notifState === "granted" ? "secondary" : "ghost"}
              disabled={notifState === "granted" || notifState === "denied"}
              onClick={() => void handleEnableNotifications()}
            >
              {notifState === "granted"
                ? "Notifications on"
                : notifState === "denied"
                  ? "Notifications blocked"
                  : "Enable notifications"}
            </Button>
          )}
        </div>
        <p className="mt-2 text-xs text-stone-400">
          Plays a chime and sends a desktop notification when a work or break phase finishes.
        </p>
      </Card>

      <Card>
        <SectionTitle>Sessions</SectionTitle>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-stone-500">
            {sessions.length} saved focus {sessions.length === 1 ? "session" : "sessions"}.
          </p>
          <Button
            variant="danger"
            disabled={sessions.length === 0}
            onClick={async () => {
              const ok = await confirm({
                title: "Clear focus history?",
                message: `Delete all ${sessions.length} saved sessions? This cannot be undone.`,
                confirmLabel: "Clear all",
                danger: true,
              });
              if (ok) {
                await clearAll();
                push("Focus history cleared");
              }
            }}
          >
            Clear history
          </Button>
        </div>
      </Card>
    </div>
  );
}
