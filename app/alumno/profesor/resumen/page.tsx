import type { Metadata } from "next";
import { TeacherAnalyticsDashboard } from "@/components/student/teacher-analytics";
import { hasDatabaseUrl } from "@/lib/db/client";
import { getLocaleFromCookies } from "@/lib/locale-server";
import { canAccessTeacherRole, getAuthContext } from "@/lib/materials/auth";
import { siteUrl } from "@/lib/site-config";
import { getStudentContent } from "@/lib/student-content";
import { getTeacherAnalytics } from "@/lib/teacher/analytics";
import {
  buildCalendarFeedUrls,
  createCalendarFeedToken,
  isCalendarFeedConfigured,
} from "@/lib/teacher/calendar-ics";
import { getTeacherCalendarSessions } from "@/lib/teacher/calendar-sessions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocaleFromCookies();
  const { teacher } = getStudentContent(locale);

  return {
    title: teacher.analyticsTitle,
    robots: { index: false, follow: false },
  };
}

export default async function TeacherAnalyticsPage() {
  const locale = await getLocaleFromCookies();
  const { teacher: copy } = getStudentContent(locale);

  if (!hasDatabaseUrl()) {
    return (
      <div>
        <h1 className="mt-6 text-3xl font-extrabold tracking-tight sm:text-4xl">
          {copy.analyticsTitle}
        </h1>
        <p className="mt-3 text-base text-fg-muted">
          DATABASE_URL no esta configurada.
        </p>
      </div>
    );
  }

  const [data, calendarSessions, auth] = await Promise.all([
    getTeacherAnalytics(),
    getTeacherCalendarSessions(),
    getAuthContext(),
  ]);

  const calendarSyncUrls =
    auth && canAccessTeacherRole(auth.role) && isCalendarFeedConfigured()
      ? buildCalendarFeedUrls(siteUrl, createCalendarFeedToken(auth.userId))
      : null;

  return (
    <TeacherAnalyticsDashboard
      data={data}
      calendarSessions={calendarSessions}
      calendarSyncUrls={calendarSyncUrls}
      copy={copy}
      locale={locale}
    />
  );
}
