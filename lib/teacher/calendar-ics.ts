import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_DOMAIN = "boostschool-teacher-calendar-ics:v1";
const DEFAULT_CALENDAR_TIMEZONE = "Europe/Warsaw";
const TEACHER_HOME_PATH = "/alumno/profesor";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEFAULT_CLASS_DURATION_MINUTES = 60;

export type TeacherIcsSession = {
  id: string;
  title: string;
  scheduledAt: string;
  meetUrl: string | null;
  canceledAt: string | null;
  studentId: string;
  studentName: string;
};

export type CalendarFeedUrls = {
  feedUrl: string;
  downloadUrl: string;
  webcalUrl: string;
  googleSubscribeUrl: string;
};

function getCalendarFeedSecret(): string {
  const dedicated = process.env.CALENDAR_FEED_SECRET?.trim();
  if (dedicated && dedicated.length >= 16) {
    return dedicated;
  }

  const jwtSecret = process.env.JWT_SECRET?.trim();
  if (jwtSecret && jwtSecret.length >= 16) {
    return jwtSecret;
  }

  throw new Error(
    "CALENDAR_FEED_SECRET or JWT_SECRET must be set (min 16 characters)",
  );
}

export function isCalendarFeedConfigured(): boolean {
  const dedicated = process.env.CALENDAR_FEED_SECRET?.trim();
  if (dedicated && dedicated.length >= 16) return true;
  const jwtSecret = process.env.JWT_SECRET?.trim();
  return Boolean(jwtSecret && jwtSecret.length >= 16);
}

function signUserId(userId: string): string {
  return createHmac("sha256", getCalendarFeedSecret())
    .update(`${TOKEN_DOMAIN}:${userId}`)
    .digest("base64url");
}

export function createCalendarFeedToken(userId: string): string {
  const normalized = userId.trim().toLowerCase();
  if (!UUID_PATTERN.test(normalized)) {
    throw new Error("Invalid user id for calendar feed token");
  }
  const signature = signUserId(normalized);
  return Buffer.from(`${normalized}.${signature}`).toString("base64url");
}

export function verifyCalendarFeedToken(token: string): string | null {
  try {
    if (!token || !isCalendarFeedConfigured()) {
      return null;
    }

    const decoded = Buffer.from(token, "base64url").toString("utf-8");
    const dotIndex = decoded.indexOf(".");
    if (dotIndex === -1) {
      return null;
    }

    const userId = decoded.slice(0, dotIndex).trim().toLowerCase();
    const signature = decoded.slice(dotIndex + 1);
    if (!UUID_PATTERN.test(userId) || !signature) {
      return null;
    }

    const expected = signUserId(userId);
    const sigBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);
    if (
      sigBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(sigBuffer, expectedBuffer)
    ) {
      return null;
    }

    return userId;
  } catch {
    return null;
  }
}

export function buildCalendarFeedUrls(
  baseUrl: string,
  token: string,
): CalendarFeedUrls {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const downloadUrl = `/api/teacher/calendar.ics?token=${encodeURIComponent(token)}`;
  const feedUrl = `${normalizedBase}${downloadUrl}`;
  const webcalUrl = feedUrl.replace(/^https?:\/\//i, "webcal://");
  const googleSubscribeUrl = `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl)}`;

  return { feedUrl, downloadUrl, webcalUrl, googleSubscribeUrl };
}

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

/** Fold RFC 5545 content lines at 75 octets without splitting UTF-8 characters. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) {
    return line;
  }

  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;

  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > limit) {
      chunks.push(current);
      current = ` ${char}`;
      currentBytes = 1 + charBytes;
      limit = 75;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks.join("\r\n");
}

function sessionSummary(session: TeacherIcsSession): string {
  const student = session.studentName.trim();
  const title = session.title.trim();
  if (student && title) return `${title} · ${student}`;
  if (student) return `Clase · ${student}`;
  return title || "Clase";
}

function sessionPortalUrl(
  session: TeacherIcsSession,
  siteUrl: string | undefined,
): string | null {
  if (!siteUrl) return null;
  const base = siteUrl.replace(/\/+$/, "");
  return `${base}${TEACHER_HOME_PATH}?student=${encodeURIComponent(session.studentId)}#session-${encodeURIComponent(session.id)}`;
}

export function buildTeacherIcsCalendar(
  sessions: TeacherIcsSession[],
  options: {
    calendarName?: string;
    timeZone?: string;
    siteUrl?: string;
    now?: Date;
    durationMinutes?: number;
  } = {},
): string {
  const calendarName = options.calendarName ?? "Bilingual Boost — Clases";
  const timeZone = options.timeZone ?? DEFAULT_CALENDAR_TIMEZONE;
  const now = options.now ?? new Date();
  const durationMinutes =
    options.durationMinutes ?? DEFAULT_CLASS_DURATION_MINUTES;
  const dtStamp = formatIcsUtc(now);

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Bilingual Boost//Teacher Calendar//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    `X-WR-TIMEZONE:${escapeIcsText(timeZone)}`,
  ];

  for (const session of sessions) {
    if (session.canceledAt) continue;
    const start = new Date(session.scheduledAt);
    if (Number.isNaN(start.getTime())) continue;
    const end = new Date(start.getTime() + durationMinutes * 60_000);

    const summary = sessionSummary(session);
    const meetUrl = session.meetUrl?.trim() || null;
    const portalUrl = sessionPortalUrl(session, options.siteUrl);

    const descriptionParts: string[] = [];
    if (meetUrl) descriptionParts.push(`Meet: ${meetUrl}`);
    if (portalUrl) descriptionParts.push(`Ficha en BB: ${portalUrl}`);

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${session.id}-${session.studentId}@bilingualboost.online`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${formatIcsUtc(start)}`);
    lines.push(`DTEND:${formatIcsUtc(end)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (meetUrl) {
      lines.push(`LOCATION:${escapeIcsText(meetUrl)}`);
      lines.push(`URL:${meetUrl}`);
    } else if (portalUrl) {
      lines.push(`URL:${portalUrl}`);
    }
    if (descriptionParts.length > 0) {
      lines.push(`DESCRIPTION:${escapeIcsText(descriptionParts.join("\n"))}`);
    }
    lines.push("STATUS:CONFIRMED");
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");

  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}

export function buildGoogleCalendarEventUrl(
  session: TeacherIcsSession,
  options: { durationMinutes?: number; siteUrl?: string } = {},
): string | null {
  if (session.canceledAt) return null;
  const start = new Date(session.scheduledAt);
  if (Number.isNaN(start.getTime())) return null;

  const durationMinutes =
    options.durationMinutes ?? DEFAULT_CLASS_DURATION_MINUTES;
  const end = new Date(start.getTime() + durationMinutes * 60_000);

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: sessionSummary(session),
    dates: `${formatIcsUtc(start)}/${formatIcsUtc(end)}`,
  });

  const meetUrl = session.meetUrl?.trim() || null;
  const portalUrl = sessionPortalUrl(session, options.siteUrl);
  const detailsParts: string[] = [];
  if (meetUrl) {
    params.set("location", meetUrl);
    detailsParts.push(`Meet: ${meetUrl}`);
  }
  if (portalUrl) {
    detailsParts.push(`Ficha en BB: ${portalUrl}`);
  }
  if (detailsParts.length > 0) {
    params.set("details", detailsParts.join("\n"));
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
