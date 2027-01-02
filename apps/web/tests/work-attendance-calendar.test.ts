import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AttendanceCalendar } from "../components/work/attendance/AttendanceCalendar";
import { summariseDays, type DayFilter } from "../lib/work/attendance-summary";
import type { AttendanceWeek, AttendanceWeekDay } from "../services/work.service";

const HOUR = 3600;

function day(date: string, overrides: Partial<AttendanceWeekDay> = {}): AttendanceWeekDay {
  return {
    date,
    dayType: "WORKING",
    holidayName: null,
    status: "PRESENT",
    firstClockInAt: null,
    lastClockOutAt: null,
    workedSeconds: 0,
    isOpen: false,
    lateMinutes: 0,
    earlyLeaveMinutes: 0,
    sessions: [],
    ...overrides,
  };
}

// 1 October 2026 is a Thursday.
const days = [
  day("2026-10-01", { workedSeconds: 8 * HOUR }),
  day("2026-10-02", { workedSeconds: 7 * HOUR, lateMinutes: 10 }),
  // Worked on a day off: present, but neither on time nor late.
  day("2026-10-03", { dayType: "NON_WORKING", workedSeconds: 2 * HOUR, lateMinutes: 30 }),
  day("2026-10-04", { dayType: "NON_WORKING", status: "DAY_OFF" }),
  day("2026-10-05", { status: "ABSENT" }),
  day("2026-10-06", { status: "LEAVE" }),
  day("2026-10-07", { workedSeconds: 7 * HOUR, lateMinutes: 20 }),
  day("2026-10-08", { status: "UPCOMING" }),
];

test("the summary follows the filter", () => {
  const expected: Record<DayFilter, string> = {
    ALL: "4 days present · 1 on time · 2 late · 1 absent · 1 on leave · 24h 00m worked",
    PRESENT: "4 days present · 24h 00m worked",
    ON_TIME: "1 day on time · 8h 00m worked",
    LATE: "2 late days · 15m late on average · 14h 00m worked",
    ABSENT: "1 day absent",
    LEAVE: "1 day on leave",
    OFF: "2 days off · 1 worked · 2h 00m worked",
  };
  for (const [filter, text] of Object.entries(expected)) {
    assert.equal(summariseDays(days, filter as DayFilter, (d) => d.workedSeconds), text);
  }
  assert.equal(summariseDays([], "LATE", () => 0), "0 late days");
});

function render(props: Parameters<typeof AttendanceCalendar>[0], view?: "month") {
  const data: AttendanceWeek = {
    serverNow: "2026-10-08T06:00:00.000Z",
    today: "2026-10-08",
    timeZone: "Africa/Nairobi",
    employeeId: "mary",
    from: days[0].date,
    to: days[days.length - 1].date,
    workStartTime: "08:00",
    workEndTime: "17:00",
    days,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["work", "", "", "attendance", "week", { date: undefined, employeeId: "mary", view }], data);
  try {
    return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(AttendanceCalendar, { employeeId: "mary", ...props })));
  } finally {
    client.clear();
  }
}

test("the filterable month places the first day under its weekday and marks late days", () => {
  const html = render({ filterable: true, initialView: "month", title: "Attendance" }, "month");
  assert.match(html, /October 2026/);
  assert.match(html, /grid-column-start:5/);
  assert.match(html, />Late<\/span>/);
  assert.match(html, /4 days present · 1 on time · 2 late/);
});

test("the plain week keeps its original statuses, without filter or summary", () => {
  const html = render({});
  assert.match(html, /This week/);
  assert.doesNotMatch(html, />Late<|Show days|days present/);
});
