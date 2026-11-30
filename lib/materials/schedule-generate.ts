import type { Locale } from "@/lib/locale";
import { getSql } from "@/lib/db/client";
import {
  assignMaterial,
  createMaterial,
  deleteMaterial,
  getClassScheduleByStudentId,
  listClassSchedules,
} from "./repository";
import {
  hasFixedWeeklySlot,
  isUniqueViolation,
  parseClock,
  pickSlotForDay,
  weeklySlotsOf,
} from "./schedule-slots";
import {
  partsInZone,
  formatClassTitle,
  toDatetimeLocalValueInZone,
  wallTimeInZoneToUtc,
} from "./schedule-time";
import type { Material, StudentClassSchedule } from "./types";

export {
  datetimeLocalInZoneToUtcIso,
  toDatetimeLocalValueInZone,
  wallTimeInZoneToUtc,
} from "./schedule-time";

export { hasFixedWeeklySlot };

export function upcomingOccurrences(
  schedule: StudentClassSchedule,
  from: Date = new Date(),
): Date[] {
  const slots = weeklySlotsOf(schedule)
    .map((slot) => {
      const clock = parseClock(slot.timeLocal);
      if (!clock) return null;
      return { weekday: slot.weekday, ...clock };
    })
    .filter((slot): slot is { weekday: number; hour: number; minute: number } =>
      Boolean(slot),
    );
  if (slots.length === 0) {
    return [];
  }

  const results: Date[] = [];
  const cursor = new Date(from.getTime());
  const maxDays = Math.max(1, schedule.horizonWeeks) * 7 + 1;
  const maxResults = schedule.horizonWeeks * slots.length;

  for (let i = 0; i < maxDays && results.length < maxResults; i += 1) {
    const day = new Date(cursor.getTime() + i * 24 * 60 * 60 * 1000);
    const parts = partsInZone(day, schedule.timezone);
    for (const slot of slots) {
      if (parts.weekday !== slot.weekday) {
        continue;
      }
      const occurrence = wallTimeInZoneToUtc(
        parts.year,
        parts.month,
        parts.day,
        slot.hour,
        slot.minute,
        schedule.timezone,
      );
      if (occurrence.getTime() < from.getTime() - 60_000) {
        continue;
      }
      results.push(occurrence);
    }
  }

  results.sort((a, b) => a.getTime() - b.getTime());
  return results.slice(0, maxResults);
}

/**
 * Canceled rows count as "taken", so a canceled date is never regenerated.
 */
async function materialExistsForOccurrence(
  schedule: StudentClassSchedule,
  scheduledAtIso: string,
): Promise<boolean> {
  const sql = getSql();
  const rows = (await sql`
    SELECT m.id
    FROM materials m
    INNER JOIN student_materials sm ON sm.material_id = m.id
    WHERE sm.user_id = ${schedule.studentUserId}::uuid
      AND (
        m.scheduled_at = ${scheduledAtIso}::timestamptz
        OR m.original_scheduled_at = ${scheduledAtIso}::timestamptz
      )
    LIMIT 1
  `) as { id: string }[];
  return rows.length > 0;
}

/** Epoch ms of upcoming classes this student already has canceled. */
async function canceledOccurrenceTimes(
  studentUserId: string,
): Promise<Set<number>> {
  const sql = getSql();
  const rows = (await sql`
    SELECT m.scheduled_at
    FROM materials m
    INNER JOIN student_materials sm ON sm.material_id = m.id
    WHERE sm.user_id = ${studentUserId}::uuid
      AND m.canceled_at IS NOT NULL
      AND m.scheduled_at IS NOT NULL
      AND m.scheduled_at >= now()
  `) as { scheduled_at: string }[];

  const times = new Set<number>();
  for (const row of rows) {
    const time = new Date(row.scheduled_at).getTime();
    if (!Number.isNaN(time)) times.add(time);
  }
  return times;
}

type FutureSessionRow = {
  id: string;
  description: string | null;
  scheduled_at: string;
};

/**
 * Rebuild upcoming class slots for a student from their fixed weekly schedule.
 * Keeps homework text (oldest homework → next occurrence), deletes empty
 * weekly shells, then fills the horizon. Manual extras, one-off reschedules
 * (original_scheduled_at) and canceled classes are left alone.
 */
export async function realignFutureSessionsForSchedule(
  schedule: StudentClassSchedule,
  locale: Locale = "es",
): Promise<number> {
  if (!schedule.active || !hasFixedWeeklySlot(schedule)) {
    return 0;
  }

  const slots = weeklySlotsOf(schedule);
  if (slots.length === 0) {
    return 0;
  }

  const sql = getSql();
  // Only weekly shells for this schedule. Manual extras (schedule_id null),
  // pinned reschedules and canceled classes stay put.
  const future = (await sql`
    SELECT m.id, m.description, m.scheduled_at
    FROM materials m
    INNER JOIN student_materials sm ON sm.material_id = m.id
    WHERE sm.user_id = ${schedule.studentUserId}::uuid
      AND m.scheduled_at >= now()
      AND m.schedule_id = ${schedule.id}::uuid
      AND m.original_scheduled_at IS NULL
      AND m.canceled_at IS NULL
    ORDER BY m.scheduled_at ASC
  `) as FutureSessionRow[];

  const withHomework = future.filter((row) => Boolean(row.description?.trim()));
  const empty = future.filter((row) => !row.description?.trim());
  const canceled = await canceledOccurrenceTimes(schedule.studentUserId);
  // A canceled date stays empty: it is skipped instead of refilled.
  const occurrences = upcomingOccurrences(schedule).filter(
    (occurrence) => !canceled.has(occurrence.getTime()),
  );

  await sql`
    UPDATE materials
    SET schedule_id = NULL
    WHERE schedule_id = ${schedule.id}::uuid
      AND scheduled_at >= now()
      AND original_scheduled_at IS NULL
      AND canceled_at IS NULL
  `;

  // Empty future classes are regenerated cleanly from the schedule
  for (const row of empty) {
    await deleteMaterial(row.id);
  }

  const pairCount = Math.min(withHomework.length, occurrences.length);
  for (let i = 0; i < pairCount; i += 1) {
    const row = withHomework[i];
    const occurrence = occurrences[i];
    const scheduledAt = occurrence.toISOString();
    const title = formatClassTitle(schedule.titleTemplate, occurrence, locale, schedule.timezone);
    // Drop empty shells that still claim this slot (orphans / races)
    await sql`
      DELETE FROM materials
      WHERE schedule_id = ${schedule.id}::uuid
        AND scheduled_at = ${scheduledAt}::timestamptz
        AND id <> ${row.id}::uuid
        AND canceled_at IS NULL
        AND (description IS NULL OR btrim(description) = '')
    `;
    await sql`
      UPDATE materials
      SET
        schedule_id = ${schedule.id}::uuid,
        scheduled_at = ${scheduledAt}::timestamptz,
        meet_url = ${schedule.meetUrl},
        title = ${title}
      WHERE id = ${row.id}::uuid
    `;
  }

  // Extra homework beyond the horizon: keep text, snap clock to matching slot
  for (let i = pairCount; i < withHomework.length; i += 1) {
    const row = withHomework[i];
    const parts = partsInZone(new Date(row.scheduled_at), schedule.timezone);
    const local = toDatetimeLocalValueInZone(row.scheduled_at, schedule.timezone);
    const originalHour = Number(local.slice(11, 13));
    const originalMinute = Number(local.slice(14, 16));
    const slot = pickSlotForDay(
      slots,
      parts.weekday,
      Number.isFinite(originalHour) ? originalHour : 0,
      Number.isFinite(originalMinute) ? originalMinute : 0,
    );
    const clock = parseClock(slot.timeLocal);
    if (!clock) continue;
    const occurrence = wallTimeInZoneToUtc(
      parts.year,
      parts.month,
      parts.day,
      clock.hour,
      clock.minute,
      schedule.timezone,
    );
    const title = formatClassTitle(schedule.titleTemplate, occurrence, locale, schedule.timezone);
    await sql`
      UPDATE materials
      SET
        schedule_id = NULL,
        scheduled_at = ${occurrence.toISOString()}::timestamptz,
        meet_url = COALESCE(meet_url, ${schedule.meetUrl}),
        title = ${title}
      WHERE id = ${row.id}::uuid
    `;
  }

  return generateSessionsForSchedule(schedule, locale);
}

export async function generateSessionsForSchedule(
  schedule: StudentClassSchedule,
  locale: Locale = "es",
): Promise<number> {
  if (!schedule.active || !hasFixedWeeklySlot(schedule)) {
    return 0;
  }

  let created = 0;
  const canceled = await canceledOccurrenceTimes(schedule.studentUserId);
  for (const occurrence of upcomingOccurrences(schedule)) {
    if (canceled.has(occurrence.getTime())) {
      continue;
    }
    const scheduledAt = occurrence.toISOString();
    if (await materialExistsForOccurrence(schedule, scheduledAt)) {
      continue;
    }

    const title = formatClassTitle(schedule.titleTemplate, occurrence, locale, schedule.timezone);
    try {
      const material = await createMaterial({
        title,
        description: null,
        url: null,
        locale,
        scheduledAt,
        meetUrl: schedule.meetUrl,
        scheduleId: schedule.id,
      });
      await assignMaterial(schedule.studentUserId, material.id);
      created += 1;
    } catch (error) {
      if (isUniqueViolation(error)) continue;
      throw error;
    }
  }
  return created;
}

export async function generateSessionsForAllSchedules(
  locale: Locale = "es",
): Promise<number> {
  const schedules = await listClassSchedules();
  let total = 0;
  for (const schedule of schedules) {
    total += await generateSessionsForSchedule(schedule, locale);
  }
  return total;
}

/** Fill missing upcoming weekly shells for one student (no realign). */
export async function ensureHorizonForStudent(
  studentUserId: string,
  locale: Locale = "es",
): Promise<number> {
  const schedule = await getClassScheduleByStudentId(studentUserId);
  if (!schedule) return 0;
  return generateSessionsForSchedule(schedule, locale);
}

/** Create one class session for a student (weekly or class-by-class). */
export async function createClassSessionForStudent(input: {
  studentUserId: string;
  scheduledAt: Date;
  locale?: Locale;
}): Promise<Material> {
  const locale = input.locale ?? "es";
  const schedule = await getClassScheduleByStudentId(input.studentUserId);
  const timezone = schedule?.timezone ?? "Europe/Warsaw";
  const titleTemplate = schedule?.titleTemplate ?? "Clase";
  const meetUrl = schedule?.meetUrl ?? null;
  const title = formatClassTitle(titleTemplate, input.scheduledAt, locale, timezone);

  const material = await createMaterial({
    title,
    description: null,
    url: null,
    locale,
    scheduledAt: input.scheduledAt.toISOString(),
    meetUrl,
    // Manual sessions stay outside the weekly unique (schedule_id, scheduled_at) index
    scheduleId: null,
  });
  await assignMaterial(input.studentUserId, material.id);
  return material;
}
