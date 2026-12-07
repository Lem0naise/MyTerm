"use node";

import { action, internalAction } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import { disambiguateUids } from "./lib/ics";

type IcsProperty = {
  name: string;
  params: Record<string, string>;
  value: string;
};

type ParsedEvent = {
  uid: string;
  title: string;
  description?: string;
  location?: string;
  startTime: string; // HH:MM
  endTime?: string;
  isRecurring: boolean;
  dayOfWeek?: number;
  recurrenceStart?: string; // YYYY-MM-DD
  recurrenceEnd?: string;
  specificDate?: string;
};

// ---------------------------------------------------------------------------
// Timezone helpers (no external dependencies)
//
// ICS datetimes come in three flavours:
//   - UTC:      DTSTART:20260922T090000Z
//   - Zoned:    DTSTART;TZID=Europe/London:20260922T100000
//   - Floating: DTSTART:20260922T100000  (wall-clock, no zone)
//   - Date-only: DTSTART;VALUE=DATE:20260922
//
// We resolve each to an absolute instant and then render it in the user's
// local timezone, so the stored "HH:MM" is the wall-clock time the user
// actually experiences. Floating/date-only values are kept as-is.
// ---------------------------------------------------------------------------

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function partsToYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
}

function getTimeZoneOffsetMs(timeZone: string, instantMs: number): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, number> = {};
  for (const part of fmt.formatToParts(new Date(instantMs))) {
    if (part.type !== "literal") map[part.type] = parseInt(part.value, 10);
  }
  const asUtc = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    map.hour,
    map.minute,
    map.second,
  );
  return asUtc - instantMs;
}

// Convert a wall-clock time in an IANA timezone to a UTC epoch (ms)
function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const offset1 = getTimeZoneOffsetMs(timeZone, guess);
  const candidate = guess - offset1;
  const offset2 = getTimeZoneOffsetMs(timeZone, candidate);
  return offset2 === offset1 ? candidate : guess - offset2;
}

// Format a UTC epoch (ms) as wall-clock date/time in the target IANA timezone
function formatInTimeZone(
  instantMs: number,
  timeZone: string,
): { date: string; time: string } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const part of fmt.formatToParts(new Date(instantMs))) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${map.hour}:${map.minute}`,
  };
}

type DtValue = {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
  utc: boolean;
  dateOnly: boolean;
};

function parseDtValue(raw: string): DtValue | null {
  const val = raw.replace(/^VALUE=DATE:/i, "").trim();

  if (/^\d{8}$/.test(val)) {
    return {
      year: parseInt(val.slice(0, 4), 10),
      month: parseInt(val.slice(4, 6), 10),
      day: parseInt(val.slice(6, 8), 10),
      utc: false,
      dateOnly: true,
    };
  }

  const match = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!match) return null;

  return {
    year: parseInt(match[1], 10),
    month: parseInt(match[2], 10),
    day: parseInt(match[3], 10),
    hour: parseInt(match[4], 10),
    minute: parseInt(match[5], 10),
    utc: !!match[7],
    dateOnly: false,
  };
}

function resolveToZone(
  value: DtValue,
  tzid: string | undefined,
  targetTz: string,
): { date: string; time?: string } {
  if (value.dateOnly) {
    return { date: partsToYmd(value.year, value.month, value.day) };
  }

  let instant: number | null = null;
  if (value.utc) {
    instant = Date.UTC(
      value.year,
      value.month - 1,
      value.day,
      value.hour!,
      value.minute!,
    );
  } else if (tzid) {
    try {
      instant = zonedWallTimeToUtc(
        value.year,
        value.month,
        value.day,
        value.hour!,
        value.minute!,
        tzid,
      );
    } catch {
      instant = null;
    }
  }

  if (instant === null) {
    // Floating time — no timezone info, keep the literal wall-clock time
    return {
      date: partsToYmd(value.year, value.month, value.day),
      time: `${pad2(value.hour!)}:${pad2(value.minute!)}`,
    };
  }

  try {
    return formatInTimeZone(instant, targetTz);
  } catch {
    return formatInTimeZone(instant, "UTC");
  }
}

// ---------------------------------------------------------------------------
// ICS parsing
// ---------------------------------------------------------------------------

function parseIcs(text: string, targetTz: string): ParsedEvent[] {
  const events: ParsedEvent[] = [];

  // Unfold lines (RFC 5545 line folding)
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);

  let inEvent = false;
  let inAlarm = false;
  let current: IcsProperty[] = [];

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      inEvent = true;
      inAlarm = false;
      current = [];
      continue;
    }
    if (line === "END:VEVENT") {
      inEvent = false;
      inAlarm = false;
      if (current.length > 0) {
        const event = parseEvent(current, targetTz);
        if (event) events.push(event);
      }
      continue;
    }
    if (!inEvent) continue;
    if (line === "BEGIN:VALARM") {
      inAlarm = true;
      continue;
    }
    if (line === "END:VALARM") {
      inAlarm = false;
      continue;
    }
    if (inAlarm) continue;

    // Handle property;param=value:value format
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const left = line.substring(0, colonIdx);
    const value = line.substring(colonIdx + 1).trim();

    const segments = left.split(";");
    const name = segments[0].toUpperCase();
    const params: Record<string, string> = {};
    for (const segment of segments.slice(1)) {
      const eq = segment.indexOf("=");
      if (eq !== -1) params[segment.slice(0, eq).toUpperCase()] = segment.slice(eq + 1);
    }

    current.push({ name, params, value });
  }

  disambiguateUids(events);
  return events;
}

function parseEvent(props: IcsProperty[], targetTz: string): ParsedEvent | null {
  const find = (name: string) => props.find((p) => p.name === name);

  const summary = find("SUMMARY");
  if (!summary) return null;

  const title = decodeIcsText(summary.value || "Untitled");
  const icsUid = find("UID")?.value;
  const descriptionProp = find("DESCRIPTION");
  const locationProp = find("LOCATION");
  const description = descriptionProp
    ? decodeIcsText(descriptionProp.value)
    : undefined;
  const location = locationProp ? decodeIcsText(locationProp.value) : undefined;

  const dtstartProp = find("DTSTART");
  const dtendProp = find("DTEND");
  const rruleProp = find("RRULE");
  if (!dtstartProp) return null;

  const startValue = parseDtValue(dtstartProp.value);
  if (!startValue) return null;

  const start = resolveToZone(startValue, dtstartProp.params.TZID, targetTz);

  let end: { date: string; time?: string } | null = null;
  if (dtendProp) {
    const endValue = parseDtValue(dtendProp.value);
    if (endValue) {
      end = resolveToZone(endValue, dtendProp.params.TZID, targetTz);
    }
  }

  const startTime = start.time ?? "09:00";
  const endTime = end?.time;
  const startDate = start.date;
  // Deterministic fallback keeps re-imports stable for calendars without UID.
  const uid =
    icsUid ||
    `${title}|${startDate}|${startTime}|${endTime ?? ""}|${rruleProp?.value ?? ""}`;

  if (rruleProp) {
    // Parse RRULE for weekly recurrence
    const rruleProps: Record<string, string> = {};
    rruleProp.value.split(";").forEach((part) => {
      const [k, v] = part.split("=");
      rruleProps[k] = v;
    });

    const freq = rruleProps["FREQ"];
    if (freq === "WEEKLY") {
      // Midday anchor avoids DST/day boundary shifts when deriving the weekday
      const d = new Date(startDate + "T12:00:00");
      const dayOfWeek = d.getDay();
      let recurrenceEnd: string | undefined;

      if (rruleProps["UNTIL"]) {
        const untilValue = parseDtValue(rruleProps["UNTIL"]);
        if (untilValue) {
          recurrenceEnd = resolveToZone(untilValue, undefined, targetTz).date;
        }
      } else if (rruleProps["COUNT"]) {
        const count = parseInt(rruleProps["COUNT"], 10);
        const rawInterval = rruleProps["INTERVAL"]
          ? parseInt(rruleProps["INTERVAL"], 10)
          : 1;
        const interval = Number.isFinite(rawInterval) && rawInterval >= 1 ? rawInterval : 1;
        if (Number.isFinite(count) && count >= 1) {
          // Inclusive end: COUNT=1 ends on startDate; COUNT=N spans (N-1) intervals.
          const endD = new Date(d);
          endD.setDate(endD.getDate() + (count - 1) * 7 * interval);
          recurrenceEnd = partsToYmd(
            endD.getFullYear(),
            endD.getMonth() + 1,
            endD.getDate(),
          );
        }
      }

      return {
        uid,
        title,
        description,
        location,
        startTime,
        endTime,
        isRecurring: true,
        dayOfWeek,
        recurrenceStart: startDate,
        recurrenceEnd,
      };
    }
    // For other frequencies, treat as one-off
  }

  return {
    uid,
    title,
    description,
    location,
    startTime,
    endTime,
    isRecurring: false,
    specificDate: startDate,
  };
}

function decodeIcsText(text: string): string {
  return text
    .replace(/\\n/g, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

// ---------------------------------------------------------------------------
// Fetching
//
// The URL is user-supplied and fetched server-side, so keep it to public
// http(s) hosts, follow redirects manually (validating each hop) and cap the
// body size and duration.
// ---------------------------------------------------------------------------

const MAX_ICS_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 4;
const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];

function isPrivateIpv4(host: string): boolean {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const first = Number(match[1]);
  const second = Number(match[2]);
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 100 && second >= 64 && second <= 127) ||
    first >= 224
  );
}

function isPrivateIpv6(host: string): boolean {
  const value = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!value.includes(":")) return false;
  return (
    value === "::" ||
    value === "::1" ||
    value.startsWith("fc") ||
    value.startsWith("fd") ||
    /^fe[89ab][0-9a-f]?:/.test(value) ||
    value.startsWith("ff") ||
    value.startsWith("64:ff9b:") ||
    value.startsWith("::ffff:")
  );
}

function isBlockedIp(address: string): boolean {
  return isPrivateIpv4(address) || isPrivateIpv6(address);
}

function assertFetchableUrl(raw: string, base?: URL): URL {
  let url: URL;
  try {
    url = base ? new URL(raw, base) : new URL(raw);
  } catch {
    throw new Error("Invalid calendar URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Calendar URLs must start with http:// or https://");
  }
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  if (
    !host ||
    host === "localhost" ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix)) ||
    isBlockedIp(host)
  ) {
    throw new Error("That calendar host is not allowed");
  }
  return url;
}

async function assertResolvedHostPublic(url: URL): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (isBlockedIp(host)) {
    throw new Error("That calendar host is not allowed");
  }
  // Skip DNS lookup for literal public IPs.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) return;
  let records: { address: string }[];
  try {
    const dnsMod = "node:dns/promises";
    const { lookup } = (await import(dnsMod)) as {
      lookup: (
        hostname: string,
        options: { all: true; verbatim: true },
      ) => Promise<{ address: string }[]>;
    };
    records = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error("Could not resolve calendar host");
  }
  if (records.length === 0 || records.some((r) => isBlockedIp(r.address))) {
    throw new Error("That calendar host is not allowed");
  }
}

async function fetchCalendar(
  start: URL,
  signal: AbortSignal,
): Promise<Response> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertResolvedHostPublic(current);
    const response = await fetch(current.toString(), {
      headers: { Accept: "text/calendar, text/plain, */*" },
      signal,
      redirect: "manual",
    });
    if (response.status < 300 || response.status >= 400) return response;
    const location = response.headers.get("location");
    if (!location) throw new Error("Calendar redirect had no location");
    current = assertFetchableUrl(location, current);
  }
  throw new Error("Too many calendar redirects");
}

async function readBodyWithLimit(
  response: Response,
  maxBytes: number,
): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error("The calendar file is too large");
  }
  if (!response.body) {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
      throw new Error("The calendar file is too large");
    }
    return new TextDecoder().decode(buffer);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error("The calendar file is too large");
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function importIcsUrlForUser(
  ctx: ActionCtx,
  userId: Id<"users">,
  { url, name, timezone }: { url: string; name: string; timezone?: string },
) {
  const targetTz = timezone && timezone.trim() ? timezone : "UTC";
  const target = assertFetchableUrl(url);

  let text: string;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchCalendar(target, controller.signal);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    text = await readBodyWithLimit(res, MAX_ICS_BYTES);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    throw new Error(`Failed to fetch calendar: ${message}`);
  } finally {
    clearTimeout(timeout);
  }

  if (!/BEGIN:VCALENDAR/i.test(text)) {
    throw new Error("That URL did not return an iCalendar file");
  }

  const parsed = parseIcs(text, targetTz);
  if (parsed.length === 0) {
    throw new Error("No events found in the calendar file");
  }

  await ctx.runMutation(internal.icsImportInternal.storeIcsData, {
    userId,
    feedUrl: url,
    feedName: name,
    events: parsed,
  });

  return { count: parsed.length };
}

export const importIcsUrl = action({
  args: {
    url: v.string(),
    name: v.string(),
    timezone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await importIcsUrlForUser(ctx, userId, args);
  },
});

export const importIcsUrlInternal = internalAction({
  args: {
    userId: v.id("users"),
    url: v.string(),
    name: v.string(),
    timezone: v.optional(v.string()),
  },
  handler: async (ctx, { userId, ...args }) => {
    return await importIcsUrlForUser(ctx, userId, args);
  },
});
