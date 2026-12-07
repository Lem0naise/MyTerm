import { useState } from "react";
import {
  updatePomoSettings,
  updatePreferences,
  usePreferences,
} from "../../data/preferencesStore";
import { usePomoSessions } from "../../data/usePomoSessions";
import { useToast } from "../../data/toastContext";
import { useConfirm } from "../ui/confirmContext";
import { Button } from "../ui/Button";
import { Card, SectionTitle } from "../ui/Feedback";
import { Field, TextInput } from "../ui/Field";
import { normalizeSettings } from "../../lib/pomo";
import { playChime, unlockAudio } from "../pomo/sound";
import {
  getNotificationPermission,
  requestNotificationPermission,
  type NotificationState,
} from "../pomo/notifications";

export function FocusSettings() {
  const prefs = usePreferences();
  const { push } = useToast();
  const confirm = useConfirm();
  const { sessions, clearAll } = usePomoSessions();
  const [work, setWork] = useState(String(prefs.pomo.work));
  const [shortBreak, setShortBreak] = useState(String(prefs.pomo.shortBreak));
  const [longBreak, setLongBreak] = useState(String(prefs.pomo.longBreak));
  const [prevPrefsKey, setPrevPrefsKey] = useState(
    `${prefs.pomo.work}:${prefs.pomo.shortBreak}:${prefs.pomo.longBreak}`,
  );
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
