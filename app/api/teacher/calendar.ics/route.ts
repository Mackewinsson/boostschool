import { NextResponse } from "next/server";
import { findUserById } from "@/lib/auth/users";
import { hasDatabaseUrl } from "@/lib/db/client";
import { canAccessTeacherRole } from "@/lib/materials/auth";
import { siteUrl } from "@/lib/site-config";
import { ANALYTICS_TIMEZONE } from "@/lib/teacher/analytics";
import {
  buildTeacherIcsCalendar,
  isCalendarFeedConfigured,
  verifyCalendarFeedToken,
} from "@/lib/teacher/calendar-ics";
import { getTeacherCalendarIcsSessions } from "@/lib/teacher/calendar-sessions";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!hasDatabaseUrl()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 },
    );
  }

  if (!isCalendarFeedConfigured()) {
    return NextResponse.json(
      { error: "Calendar feed secret not configured" },
      { status: 503 },
    );
  }

  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token")?.trim() ?? "";
  const userId = verifyCalendarFeedToken(token);

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await findUserById(userId);
  if (!user || !user.active || !canAccessTeacherRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sessions = await getTeacherCalendarIcsSessions();
  const ics = buildTeacherIcsCalendar(sessions, {
    siteUrl,
    timeZone: ANALYTICS_TIMEZONE,
  });

  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="bilingual-boost-clases.ics"',
      "Cache-Control": "private, max-age=300",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
}
