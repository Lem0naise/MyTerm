import { useEffect, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { getTodayLocal } from "../../lib/date";
import {
  DEFAULT_CATCHUP_LOOKBACK_DAYS,
  clampLookback,
} from "../../lib/preferences";
import type { Feed } from "../../lib/types";
import { useToast } from "../../data/toastContext";
import { updatePreferences, usePreferences } from "../../data/preferencesStore";
import { errorMessage } from "../../data/toastContext";
import { useConfirm } from "../ui/confirmContext";
import { Button } from "../ui/Button";
import { Card, SectionTitle } from "../ui/Feedback";
import { Field, Select, TextInput } from "../ui/Field";

const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

type SettingsEvent = {
  _id: string;
  title: string;
  source: "ical" | "manual";
  isRecurring: boolean;
  dayOfWeek?: number;
  specificDate?: string;
  recurrenceStart?: string;
  recurrenceEnd?: string;
  startTime: string;
  location?: string;
  moduleName?: string;
};

function userTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

function formatSynced(timestamp?: number): string | null {
  if (!timestamp) return null;
  return new Date(timestamp).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TimetableSettings() {
  const feeds = useQuery(api.timetable.listFeeds) as Feed[] | null | undefined;
  const events = useQuery(api.timetable.list) as SettingsEvent[] | null | undefined;
  const removeFeed = useMutation(api.timetable.removeFeed);
  const removeEvent = useMutation(api.timetable.remove);
  const importIcs = useAction(api.icsImport.importIcsUrl);
  const { push } = useToast();
  const confirm = useConfirm();

  const [showIcsForm, setShowIcsForm] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [busyFeedId, setBusyFeedId] = useState<string | null>(null);
  const prefs = usePreferences();

  const ignoredTitles = useQuery(api.ignored.list);
  const addIgnored = useMutation(api.ignored.add);
  const removeIgnored = useMutation(api.ignored.remove);
  const [newIgnoredTitle, setNewIgnoredTitle] = useState("");

  const manualEvents = events?.filter((event) => event.source === "manual") ?? [];

  const refreshFeed = async (feed: Feed) => {
    setBusyFeedId(feed._id);
    try {
      const result = await importIcs({
        url: feed.url,
        name: feed.name,
        timezone: userTimezone(),
      });
      push(`Refreshed ${feed.name} (${result.count} events)`);
    } catch (error) {
      push(errorMessage(error, "Couldn't refresh the feed"), "error");
    } finally {
      setBusyFeedId(null);
    }
  };

  const deleteFeed = async (feed: Feed) => {
    const ok = await confirm({
      title: "Delete calendar feed?",
      message: `Remove "${feed.name}" and its events. Catch-up tasks are kept but unlinked.`,
      confirmLabel: "Delete feed",
      danger: true,
    });
    if (!ok) return;
    try {
      await removeFeed({ id: feed._id as Id<"icalFeeds"> });
      push("Calendar feed deleted");
    } catch (error) {
      push(errorMessage(error, "Couldn't delete the feed"), "error");
    }
  };

  const deleteEvent = async (event: SettingsEvent) => {
    const ok = await confirm({
      title: "Delete event?",
      message: `Remove "${event.title}" and its recorded occurrences?`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await removeEvent({ id: event._id as Id<"timetableEvents"> });
      push("Event deleted");
    } catch (error) {
      push(errorMessage(error, "Couldn't delete the event"), "error");
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle
          right={
            <Button variant="ghost" size="sm" onClick={() => setShowIcsForm((v) => !v)}>
              + Add feed
            </Button>
          }
        >
          Calendar feeds
        </SectionTitle>

        {showIcsForm && (
          <IcsImportForm
            onDone={() => setShowIcsForm(false)}
            onImported={() => push("Timetable imported")}
          />
        )}

        {feeds == null ? (
          <p className="text-xs text-stone-400">Loading…</p>
        ) : feeds.length === 0 ? (
          <p className="text-xs text-stone-400">
            No feeds yet. Add your university timetable iCal link.
          </p>
        ) : (
          <div className="space-y-1.5">
            {feeds.map((feed) => (
              <div
                key={feed._id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-cream-200 bg-cream-50 p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-stone-700">
                    {feed.name}
                  </p>
                  <p className="truncate text-xs text-stone-400">{feed.url}</p>
                  <p className="text-xs text-stone-400">
                    {formatSynced(feed.lastSynced)
                      ? `Synced ${formatSynced(feed.lastSynced)}`
                      : "Not synced yet"}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busyFeedId === feed._id}
                  onClick={() => void refreshFeed(feed)}
                >
                  {busyFeedId === feed._id ? "Refreshing…" : "Refresh"}
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => void deleteFeed(feed)}
                >
                  Delete
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle
          right={
            <Button variant="ghost" size="sm" onClick={() => setShowManualForm((v) => !v)}>
              + Add event
            </Button>
          }
        >
          Manual events
        </SectionTitle>
        {showManualForm && <ManualEventForm onDone={() => setShowManualForm(false)} />}
        {manualEvents.length === 0 ? (
          <p className="text-xs text-stone-400">No manually added events.</p>
        ) : (
          <div className="space-y-1.5">
            {manualEvents.map((event) => (
              <div
                key={event._id}
                className="flex items-center justify-between gap-2 rounded-lg border border-cream-200 bg-cream-50 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-stone-700">
                    {event.title}
                  </p>
                  <p className="text-xs text-stone-400">
                    {event.isRecurring
                      ? `Every ${DAYS[event.dayOfWeek ?? 0]} at ${event.startTime}`
                      : `${event.specificDate ?? "One-off"} at ${event.startTime}`}
                    {event.location ? ` · ${event.location}` : ""}
                  </p>
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => void deleteEvent(event)}
                >
                  Delete
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle>Ignored event titles</SectionTitle>
        <p className="-mt-1 mb-2 text-xs text-stone-400">
          Events with these titles are hidden and never generate catch-up tasks.
        </p>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const title = newIgnoredTitle.trim();
            if (!title) return;
            try {
              await addIgnored({ title });
              setNewIgnoredTitle("");
            } catch (error) {
              push(errorMessage(error, "Couldn't add the title"), "error");
            }
          }}
          className="mb-2 flex gap-2"
        >
          <TextInput
            value={newIgnoredTitle}
            onChange={(event) => setNewIgnoredTitle(event.target.value)}
            placeholder="e.g. Break"
            className="flex-1"
          />
          <Button type="submit" variant="primary" disabled={!newIgnoredTitle.trim()}>
            Add
          </Button>
        </form>
        {ignoredTitles == null ? (
          <p className="text-xs text-stone-400">Loading…</p>
        ) : ignoredTitles.length === 0 ? (
          <p className="text-xs text-stone-400">No ignored titles yet.</p>
        ) : (
          <div className="space-y-1">
            {ignoredTitles.map((item) => (
              <div
                key={item._id}
                className="flex items-center justify-between gap-2 rounded-lg bg-cream-50 px-3 py-2 text-sm text-stone-600"
              >
                {item.title}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void removeIgnored({ id: item._id })}
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <SectionTitle>Catch-up tasks</SectionTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={prefs.autoCatchup ? "secondary" : "ghost"}
            aria-pressed={prefs.autoCatchup}
            onClick={() =>
              updatePreferences({ autoCatchup: !prefs.autoCatchup })
            }
          >
            {prefs.autoCatchup ? "Automatic catch-up on" : "Automatic catch-up off"}
          </Button>
          {prefs.autoCatchup && (
            <LookbackDaysInput
              value={prefs.catchupLookbackDays}
              onCommit={(days) => updatePreferences({ catchupLookbackDays: days })}
            />
          )}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-stone-400">
          Creates a task for each unresolved lecture in that window when you open
          the app. Skipped lectures are never recreated.
        </p>
      </Card>

      <Card className="border-rose-100 bg-rose-50/60">
        <SectionTitle>Getting your iCal link</SectionTitle>
        <ul className="space-y-1 text-xs text-rose-500">
          <li>Outlook / Office 365: Calendar → Share → Get a link → View only</li>
          <li>Google Calendar: Settings → calendar → Integrate → iCal address</li>
          <li>University portals: look for “Export” or “Subscribe”</li>
        </ul>
      </Card>
    </div>
  );
}

function IcsImportForm({
  onDone,
  onImported,
}: {
  onDone: () => void;
  onImported: () => void;
}) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const importIcs = useAction(api.icsImport.importIcsUrl);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!url.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await importIcs({
        url: url.trim(),
        name: name.trim() || "My timetable",
        timezone: userTimezone(),
      });
      onImported();
      onDone();
    } catch (err) {
      setError(errorMessage(err, "Import failed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mb-3 space-y-3 rounded-xl border border-cream-200 bg-cream-50 p-3"
    >
      <Field label="Feed name">
        <TextInput
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="e.g. My timetable"
        />
      </Field>
      <Field label="iCal URL">
        <TextInput
          type="url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://…"
          required
        />
      </Field>
      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-500">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={loading || !url.trim()}>
          {loading ? "Importing…" : "Import feed"}
        </Button>
      </div>
    </form>
  );
}

function ManualEventForm({ onDone }: { onDone: () => void }) {
  const createEvent = useMutation(api.timetable.create);
  const { push } = useToast();
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [isRecurring, setIsRecurring] = useState(true);
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [recurrenceStart, setRecurrenceStart] = useState(getTodayLocal());
  const [recurrenceEnd, setRecurrenceEnd] = useState("");
  const [specificDate, setSpecificDate] = useState(getTodayLocal());
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || loading) return;
    setLoading(true);
    try {
      await createEvent({
        title: title.trim(),
        location: location.trim() || undefined,
        startTime,
        endTime: endTime || undefined,
        isRecurring,
        dayOfWeek: isRecurring ? dayOfWeek : undefined,
        recurrenceStart: isRecurring ? recurrenceStart : undefined,
        recurrenceEnd: isRecurring && recurrenceEnd ? recurrenceEnd : undefined,
        specificDate: !isRecurring ? specificDate : undefined,
        source: "manual",
      });
      push("Event added");
      onDone();
    } catch (error) {
      push(errorMessage(error, "Couldn't save the event"), "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mb-3 space-y-3 rounded-xl border border-cream-200 bg-cream-50 p-3"
    >
      <Field label="Event title">
        <TextInput
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Maths lecture"
          required
        />
      </Field>
      <Field label="Location (optional)">
        <TextInput
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          placeholder="e.g. Room 101"
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Start">
          <TextInput
            type="time"
            value={startTime}
            onChange={(event) => setStartTime(event.target.value)}
          />
        </Field>
        <Field label="End">
          <TextInput
            type="time"
            value={endTime}
            onChange={(event) => setEndTime(event.target.value)}
          />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button
          variant={isRecurring ? "secondary" : "ghost"}
          className="flex-1"
          aria-pressed={isRecurring}
          onClick={() => setIsRecurring(true)}
        >
          Weekly
        </Button>
        <Button
          variant={!isRecurring ? "secondary" : "ghost"}
          className="flex-1"
          aria-pressed={!isRecurring}
          onClick={() => setIsRecurring(false)}
        >
          One-off
        </Button>
      </div>
      {isRecurring ? (
        <>
          <Field label="Day of week">
            <Select
              value={String(dayOfWeek)}
              onChange={(event) => setDayOfWeek(Number(event.target.value))}
            >
              {DAYS.map((day, index) => (
                <option key={day} value={index}>
                  {day}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="From">
              <TextInput
                type="date"
                value={recurrenceStart}
                onChange={(event) => setRecurrenceStart(event.target.value)}
                required
              />
            </Field>
            <Field label="Until (optional)">
              <TextInput
                type="date"
                value={recurrenceEnd}
                onChange={(event) => setRecurrenceEnd(event.target.value)}
              />
            </Field>
          </div>
        </>
      ) : (
        <Field label="Date">
          <TextInput
            type="date"
            value={specificDate}
            onChange={(event) => setSpecificDate(event.target.value)}
            required
          />
        </Field>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={loading || !title.trim()}>
          {loading ? "Saving…" : "Add event"}
        </Button>
      </div>
    </form>
  );
}

function LookbackDaysInput({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (days: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = Number(draft.trim());
    const next = clampLookback(
      Number.isFinite(parsed) && parsed > 0
        ? parsed
        : DEFAULT_CATCHUP_LOOKBACK_DAYS,
    );
    setDraft(String(next));
    if (next !== value) onCommit(next);
  };

  return (
    <label className="flex items-center gap-1.5 text-xs font-bold text-stone-500">
      Look back
      <TextInput
        type="number"
        min={1}
        max={60}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
        className="w-16 px-2 py-1 text-center"
      />
      days
    </label>
  );
}
