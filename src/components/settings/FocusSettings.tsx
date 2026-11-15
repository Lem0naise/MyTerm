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

function playPreview(): void {
  try {
    const ctx = new window.AudioContext();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((frequency, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      const start = ctx.currentTime + index * 0.15;
      gain.gain.setValueAtTime(0.2, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.3);
    });
  } catch {
    // Audio may be unavailable
  }
}

export function FocusSettings() {
  const prefs = usePreferences();
  const { push } = useToast();
  const confirm = useConfirm();
  const { sessions, clearAll } = usePomoSessions();
  const [work, setWork] = useState(String(prefs.pomo.work));
  const [shortBreak, setShortBreak] = useState(String(prefs.pomo.shortBreak));
  const [longBreak, setLongBreak] = useState(String(prefs.pomo.longBreak));
  const [dailyGoal, setDailyGoal] = useState(String(prefs.pomo.dailyGoal));

  const save = () => {
    const next = normalizeSettings({
      work: Number(work),
      shortBreak: Number(shortBreak),
      longBreak: Number(longBreak),
      dailyGoal: Number(dailyGoal),
    });
    updatePomoSettings(next);
    setWork(String(next.work));
    setShortBreak(String(next.shortBreak));
    setLongBreak(String(next.longBreak));
    setDailyGoal(String(next.dailyGoal));
    push("Focus settings saved");
  };

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>Session lengths</SectionTitle>
        <p className="mb-3 text-xs leading-relaxed text-stone-400">
          These are the defaults for new focus cycles and the break buttons.
        </p>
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
          <Field label="Daily goal (minutes)">
            <TextInput
              type="number"
              min={15}
              max={720}
              value={dailyGoal}
              onChange={(event) => setDailyGoal(event.target.value)}
            />
          </Field>
        </div>
        <div className="mt-3 flex justify-end">
          <Button variant="primary" onClick={save}>
            Save defaults
          </Button>
        </div>
      </Card>

      <Card>
        <SectionTitle>Sounds</SectionTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={prefs.splashSound ? "secondary" : "ghost"}
            aria-pressed={prefs.splashSound}
            onClick={() => updatePreferences({ splashSound: !prefs.splashSound })}
          >
            {prefs.splashSound ? "Sound on" : "Sound off"}
          </Button>
          {prefs.splashSound && (
            <Button variant="ghost" onClick={playPreview}>
              Preview
            </Button>
          )}
        </div>
        <p className="mt-2 text-xs text-stone-400">
          Plays a chime between work and break phases.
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
