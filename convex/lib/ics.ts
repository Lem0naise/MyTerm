// Pure helpers for importing iCalendar events. Kept free of Convex context so
// the identity/pairing rules can be unit tested directly.

import { isYmd } from "./dates";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface IcsSignatureFields {
  title: string;
  startTime: string;
  endTime?: string;
  isRecurring: boolean;
  dayOfWeek?: number;
  specificDate?: string;
  recurrenceStart?: string;
}

export interface IncomingIcsEvent extends IcsSignatureFields {
  uid: string;
  description?: string;
  location?: string;
  recurrenceEnd?: string;
}

export interface StoredIcsEvent extends IcsSignatureFields {
  _id: string;
  icalUid?: string;
}

/** A stable identity for calendars/rows that carry no usable UID. */
export function icsEventSignature(event: IcsSignatureFields): string {
  return [
    event.title,
    event.startTime,
    event.endTime ?? "",
    event.isRecurring,
    event.dayOfWeek ?? "",
    event.specificDate ?? "",
    event.recurrenceStart ?? "",
  ].join("|");
}

/**
 * Only schedules the timetable and catch-up logic can both handle are stored.
 * A recurring event without a start date would be invisible on the timetable
 * yet still look eligible for catch-up generation.
 */
export function hasValidIcsSchedule(event: IncomingIcsEvent): boolean {
  if (!event.title.trim() || !TIME_RE.test(event.startTime)) return false;
  if (event.endTime !== undefined && !TIME_RE.test(event.endTime)) return false;
  if (event.isRecurring) {
    return (
      event.dayOfWeek !== undefined &&
      Number.isInteger(event.dayOfWeek) &&
      event.dayOfWeek >= 0 &&
      event.dayOfWeek <= 6 &&
      !!event.recurrenceStart &&
      isYmd(event.recurrenceStart) &&
      (!event.recurrenceEnd || isYmd(event.recurrenceEnd)) &&
      (!event.recurrenceEnd || event.recurrenceEnd >= event.recurrenceStart)
    );
  }
  return !!event.specificDate && isYmd(event.specificDate);
}

/**
 * Match each incoming event to its existing row. UID is the primary identity and
 * the schedule signature the fallback; rows are consumed so several events that
 * share a UID (recurrence overrides) or an identical fallback UID each pair with
 * a different row rather than overwriting the same one.
 */
export function pairIcsEvents<E extends StoredIcsEvent>(
  existing: readonly E[],
  incoming: readonly IncomingIcsEvent[],
): (E | undefined)[] {
  const byUid = new Map<string, E[]>();
  const bySignature = new Map<string, E[]>();
  const remember = (map: Map<string, E[]>, key: string, event: E) => {
    const list = map.get(key);
    if (list) list.push(event);
    else map.set(key, [event]);
  };
  for (const event of existing) {
    if (event.icalUid) remember(byUid, event.icalUid, event);
    remember(bySignature, icsEventSignature(event), event);
  }

  const claimed = new Set<string>();
  const take = (list: E[] | undefined) =>
    list?.find((candidate) => !claimed.has(candidate._id));

  return incoming.map((event) => {
    const match =
      take(byUid.get(event.uid)) ??
      take(bySignature.get(icsEventSignature(event)));
    if (match) claimed.add(match._id);
    return match;
  });
}

/**
 * ICS permits several VEVENTs to share one UID (recurrence overrides), and
 * UID-less feeds derive one. A stable per-file suffix keeps every event
 * independently matchable on re-import instead of collapsing them onto one row.
 */
export function disambiguateUids(events: { uid: string }[]): void {
  const seen = new Map<string, number>();
  for (const event of events) {
    const count = (seen.get(event.uid) ?? 0) + 1;
    seen.set(event.uid, count);
    if (count > 1) event.uid = `${event.uid}#dup${count}`;
  }
}
