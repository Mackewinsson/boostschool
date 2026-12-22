"use client";

import { CalendarPlus, Check, Copy, Download } from "lucide-react";
import { useState } from "react";
import type { StudentContent } from "@/lib/student-content/types";
import type { CalendarFeedUrls } from "@/lib/teacher/calendar-ics";

type TeacherCalendarSyncProps = {
  urls: CalendarFeedUrls;
  copy: Pick<
    StudentContent["teacher"],
    | "calendarSyncToggle"
    | "calendarSyncTitle"
    | "calendarSyncHint"
    | "calendarSyncGoogleButton"
    | "calendarSyncCopyButton"
    | "calendarSyncCopied"
    | "calendarSyncDownloadButton"
  >;
};

export function TeacherCalendarSync({ urls, copy }: TeacherCalendarSyncProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(urls.feedUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <details
      className="mt-4 rounded-2xl border border-border bg-card px-5 py-3.5"
      data-testid="teacher-calendar-sync"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-fg">
        <span className="inline-flex items-center gap-2">
          <CalendarPlus className="size-4 text-accent" aria-hidden />
          {copy.calendarSyncToggle}
        </span>
      </summary>

      <div className="mt-3 border-t border-border pt-3">
        <h3 className="text-sm font-semibold text-fg">
          {copy.calendarSyncTitle}
        </h3>
        <p className="mt-1 max-w-2xl text-xs text-fg-muted">
          {copy.calendarSyncHint}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a
            href={urls.googleSubscribeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="admin-btn admin-btn--primary inline-flex items-center gap-1.5"
            style={{ fontSize: "0.8rem", padding: "0.45rem 0.85rem" }}
          >
            <CalendarPlus className="size-3.5" aria-hidden />
            {copy.calendarSyncGoogleButton}
          </a>

          <button
            type="button"
            onClick={handleCopy}
            className="admin-btn admin-btn--secondary inline-flex items-center gap-1.5"
            style={{ fontSize: "0.8rem", padding: "0.45rem 0.85rem" }}
          >
            {copied ? (
              <Check className="size-3.5" aria-hidden />
            ) : (
              <Copy className="size-3.5" aria-hidden />
            )}
            <span aria-live="polite">
              {copied ? copy.calendarSyncCopied : copy.calendarSyncCopyButton}
            </span>
          </button>

          <a
            href={urls.downloadUrl}
            download="bilingual-boost-clases.ics"
            className="admin-btn admin-btn--secondary inline-flex items-center gap-1.5"
            style={{ fontSize: "0.8rem", padding: "0.45rem 0.85rem" }}
          >
            <Download className="size-3.5" aria-hidden />
            {copy.calendarSyncDownloadButton}
          </a>
        </div>
      </div>
    </details>
  );
}
