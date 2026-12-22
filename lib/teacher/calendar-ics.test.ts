import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  buildCalendarFeedUrls,
  buildTeacherIcsCalendar,
  createCalendarFeedToken,
  escapeIcsText,
  foldIcsLine,
  isCalendarFeedConfigured,
  verifyCalendarFeedToken,
} from "./calendar-ics.ts";

const TEST_USER_ID = "123e4567-e89b-12d3-a456-426614174000";

describe("teacher calendar iCal integration", () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalFeedSecret = process.env.CALENDAR_FEED_SECRET;

  beforeEach(() => {
    delete process.env.CALENDAR_FEED_SECRET;
    process.env.JWT_SECRET = "test-jwt-secret-min-16-chars";
  });

  afterEach(() => {
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }

    if (originalFeedSecret === undefined) {
      delete process.env.CALENDAR_FEED_SECRET;
    } else {
      process.env.CALENDAR_FEED_SECRET = originalFeedSecret;
    }
  });

  it("signs and verifies feed tokens and rejects tampering", () => {
    assert.equal(isCalendarFeedConfigured(), true);
    const token = createCalendarFeedToken(TEST_USER_ID);
    assert.equal(verifyCalendarFeedToken(token), TEST_USER_ID);

    assert.equal(verifyCalendarFeedToken(`${token}x`), null);
    assert.equal(verifyCalendarFeedToken("not-a-valid-token"), null);
    assert.equal(verifyCalendarFeedToken(""), null);
  });

  it("prefers CALENDAR_FEED_SECRET over JWT_SECRET", () => {
    const jwtToken = createCalendarFeedToken(TEST_USER_ID);
    process.env.CALENDAR_FEED_SECRET = "dedicated-calendar-secret-1234";

    assert.equal(verifyCalendarFeedToken(jwtToken), null);
    const dedicatedToken = createCalendarFeedToken(TEST_USER_ID);
    assert.equal(verifyCalendarFeedToken(dedicatedToken), TEST_USER_ID);
  });

  it("builds feed, webcal, and Google Calendar subscribe URLs", () => {
    const urls = buildCalendarFeedUrls(
      "https://www.bilingualboost.online/",
      "abc.def",
    );
    assert.equal(
      urls.downloadUrl,
      "/api/teacher/calendar.ics?token=abc.def",
    );
    assert.equal(
      urls.feedUrl,
      "https://www.bilingualboost.online/api/teacher/calendar.ics?token=abc.def",
    );
    assert.equal(
      urls.webcalUrl,
      "webcal://www.bilingualboost.online/api/teacher/calendar.ics?token=abc.def",
    );
    assert.ok(
      urls.googleSubscribeUrl.startsWith(
        "https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2F",
      ),
    );
  });

  it("escapes and folds RFC 5545 text lines safely", () => {
    assert.equal(
      escapeIcsText("Clase; Ana, Bob\\1\nLine 2"),
      "Clase\\; Ana\\, Bob\\\\1\\nLine 2",
    );

    const longLine = `DESCRIPTION:${"a".repeat(120)}`;
    const folded = foldIcsLine(longLine);
    const parts = folded.split("\r\n");
    assert.ok(parts.length >= 2);
    assert.ok(parts[0].length <= 75);
    assert.ok(parts[1].startsWith(" "));
  });

  it("generates valid ICS with stable UIDs and skips canceled sessions", () => {
    const ics = buildTeacherIcsCalendar(
      [
        {
          id: "sess-1",
          title: "Clase",
          scheduledAt: "2026-12-23T16:00:00.000Z",
          meetUrl: "https://meet.google.com/abc-defg-hij",
          canceledAt: null,
          studentId: "stu-1",
          studentName: "Marta Kowalska",
        },
        {
          id: "sess-2",
          title: "Cancelada",
          scheduledAt: "2026-12-24T16:00:00.000Z",
          meetUrl: null,
          canceledAt: "2026-12-20T10:00:00.000Z",
          studentId: "stu-1",
          studentName: "Marta Kowalska",
        },
      ],
      {
        siteUrl: "https://www.bilingualboost.online",
        now: new Date("2026-12-22T07:00:00.000Z"),
      },
    );

    assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
    assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
    assert.match(ics, /UID:sess-1-stu-1@bilingualboost\.online/);
    assert.match(ics, /DTSTART:20261223T160000Z/);
    assert.match(ics, /DTEND:20261223T170000Z/);
    assert.match(ics, /SUMMARY:Clase · Marta Kowalska/);
    assert.match(ics, /LOCATION:https:\/\/meet\.google\.com\/abc-defg-hij/);
    assert.doesNotMatch(ics, /sess-2/);
  });

  it("drops CRLF-injected and non-http meetUrl values from ICS output", () => {
    const ics = buildTeacherIcsCalendar(
      [
        {
          id: "sess-crlf",
          title: "Clase",
          scheduledAt: "2026-12-23T16:00:00.000Z",
          meetUrl: "https://meet.google.com/ok\r\nATTENDEE:mailto:evil@example.com",
          canceledAt: null,
          studentId: "stu-1",
          studentName: "Marta",
        },
        {
          id: "sess-js",
          title: "Clase",
          scheduledAt: "2026-12-24T16:00:00.000Z",
          meetUrl: "javascript:alert(1)",
          canceledAt: null,
          studentId: "stu-1",
          studentName: "Marta",
        },
      ],
      {
        siteUrl: "https://www.bilingualboost.online",
        now: new Date("2026-12-22T07:00:00.000Z"),
      },
    );

    assert.doesNotMatch(ics, /ATTENDEE:/i);
    assert.doesNotMatch(ics, /javascript:/i);
    assert.doesNotMatch(ics, /LOCATION:/i);
    assert.match(ics, /URL:https:\/\/www\.bilingualboost\.online\/alumno\/profesor/);
  });
});
