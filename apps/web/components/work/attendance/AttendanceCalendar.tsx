"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { LoadingState } from "@/components/patterns/LoadingState";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAttendanceWeek } from "@/hooks/work/useWork";
import { DAY_FILTER_LABELS, isLate, matchesFilter, summariseDays, type DayFilter } from "@/lib/work/attendance-summary";
import { WEEKDAY_LABELS, formatDateOnly, formatDuration, formatTime } from "@/lib/work/format";
import type { AttendanceCalendarView, AttendanceWeekDay, AttendanceWeekStatus } from "@/services/work.service";
import { errorMessage } from "@/components/work/ui";

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function hoursMinutes(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds / 60));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

const STATUS: Record<AttendanceWeekStatus, { label: string; className: string }> = {
  PRESENT: { label: "Present", className: "bg-success-subtle text-success ring-success" },
  ABSENT: { label: "Absent", className: "bg-danger-subtle text-danger ring-danger" },
  LEAVE: { label: "On leave", className: "bg-info-subtle text-info ring-info" },
  HOLIDAY: { label: "Holiday", className: "bg-info-subtle text-info ring-info" },
  DAY_OFF: { label: "Day off", className: "bg-muted text-muted-foreground ring-ring" },
  TODAY: { label: "Today", className: "bg-info-subtle text-info ring-info" },
  UPCOMING: { label: "Upcoming", className: "bg-card text-muted-foreground ring-ring" },
  NOT_JOINED: { label: "—", className: "bg-card text-muted-foreground ring-ring" },
};

const LATE = { label: "Late", className: "bg-warning-subtle text-warning ring-warning" };

function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function statusLabel(day: AttendanceWeekDay): string {
  if (day.status === "DAY_OFF") {
    const weekday = weekdayOf(day.date);
    return weekday === 0 || weekday === 6 ? "Weekend" : "Day off";
  }
  return STATUS[day.status].label;
}

const navButton =
  "inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info disabled:cursor-not-allowed disabled:opacity-60";

const VIEW_LABELS: Record<AttendanceCalendarView, string> = { week: "Week", month: "Month" };

/**
 * One person's attendance by day: status, first in, last out and hours. Shows a Sunday-to-Saturday
 * week; `filterable` adds the month view, the day filter, late days and a summary of the days shown.
 * Key it by employee (and starting date) so it resets.
 */
export function AttendanceCalendar({
  employeeId,
  title = "This week",
  filterable = false,
  initialView = "week",
  initialDate,
}: {
  employeeId?: string;
  title?: string;
  filterable?: boolean;
  initialView?: AttendanceCalendarView;
  initialDate?: string;
}) {
  const [view, setView] = useState(initialView);
  const [date, setDate] = useState(initialDate);
  const [filter, setFilter] = useState<DayFilter>("ALL");
  const [selected, setSelected] = useState<string | null>(null);
  const month = view === "month";
  // The week is the API's default, so only the month view needs asking for.
  const week = useAttendanceWeek({ date, employeeId, view: month ? "month" : undefined });
  const data = week.data;

  // An open session keeps counting, measured on the server's clock.
  const openToday = data?.days.some((d) => d.isOpen) ?? false;
  const skew = data ? new Date(data.serverNow).getTime() - week.dataUpdatedAt : 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!openToday) return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [openToday]);

  function worked(day: AttendanceWeekDay): number {
    const open = day.sessions.find((s) => !s.clockOutAt);
    if (!open) return day.workedSeconds;
    return day.workedSeconds + Math.max(0, Math.floor((now + skew - new Date(open.clockInAt).getTime()) / 1000));
  }

  const current = !data || (data.today >= data.from && data.today <= data.to);
  const chosen = data?.days.find((d) => d.date === selected && d.sessions.length > 0) ?? null;
  const canSelect = data?.days.some((d) => d.sessions.length > 0) ?? false;

  function goTo(next: string | undefined) {
    setDate(next);
    setSelected(null);
  }

  function changeView(next: AttendanceCalendarView) {
    if (next === view) return;
    // Stay around the same days: today when it is showing, otherwise the start of the period.
    if (data) setDate(current ? undefined : data.from);
    setView(next);
    setSelected(null);
  }

  return (
    <Card className="block space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">{filterable || current ? title : "Week"}</h2>
          {data && (
            <p className="mt-0.5 text-sm text-muted-foreground">
              {month
                ? formatDateOnly(data.from, { day: undefined, month: "long" })
                : `${formatDateOnly(data.from)} – ${formatDateOnly(data.to)}`}{" "}
              · Work hours{" "}
              {data.workStartTime} – {data.workEndTime}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {filterable && (
            <>
              <NativeSelect aria-label="Show days" className="min-h-10" value={filter} onChange={(e) => setFilter(e.target.value as DayFilter)}>
                {(Object.keys(DAY_FILTER_LABELS) as DayFilter[]).map((f) => (
                  <option key={f} value={f}>
                    {DAY_FILTER_LABELS[f]}
                  </option>
                ))}
              </NativeSelect>
              <div role="group" aria-label="Calendar view" className="inline-flex rounded-lg border border-border bg-card p-1">
                {(Object.keys(VIEW_LABELS) as AttendanceCalendarView[]).map((v) => (
                  <Button
                    key={v}
                    variant="ghost"
                    type="button"
                    aria-pressed={view === v}
                    onClick={() => changeView(v)}
                    className={view === v ? "bg-info text-info-foreground hover:bg-info hover:text-info-foreground" : "text-muted-foreground"}
                  >
                    {VIEW_LABELS[v]}
                  </Button>
                ))}
              </div>
            </>
          )}
          <Button
            variant="ghost"
            type="button"
            className={navButton}
            aria-label={`Previous ${view}`}
            disabled={!data}
            onClick={() => goTo(shiftDate(data!.from, -1))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          {!current && (
            <Button type="button" variant="outline" onClick={() => goTo(undefined)}>
              This {view}
            </Button>
          )}
          <Button
            variant="ghost"
            type="button"
            className={navButton}
            aria-label={`Next ${view}`}
            disabled={!data || current}
            onClick={() => goTo(shiftDate(data!.to, 1))}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {week.isLoading ? (
        <LoadingState label={`Loading ${view}…`} />
      ) : week.isError ? (
        <div className="space-y-3">
          <div role="alert" className="rounded-lg bg-danger-subtle p-3 text-danger">We couldn&apos;t load this {view}. {errorMessage(week.error, "")}</div>
          <Button type="button" variant="outline" onClick={() => week.refetch()}>
            Try again
          </Button>
        </div>
      ) : data ? (
        <>
          <div className="overflow-x-auto">
            {month && (
              <div aria-hidden="true" className="mb-1.5 grid min-w-[36rem] grid-cols-7 gap-2 text-center text-xs font-medium text-muted-foreground">
                {WEEKDAY_LABELS.map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>
            )}
            <ol className="grid min-w-[36rem] grid-cols-7 gap-2">
              {data.days.map((day, index) => {
                const late = filterable && isLate(day);
                const style = late ? LATE : STATUS[day.status];
                const label = late ? LATE.label : statusLabel(day);
                const isToday = day.date === data.today;
                const hasSessions = day.sessions.length > 0;
                const seconds = worked(day);
                const content = (
                  <>
                    {!month && (
                      <span className={`text-xs font-medium ${isToday ? "text-info" : "text-muted-foreground"}`}>{WEEKDAY_LABELS[weekdayOf(day.date)]}</span>
                    )}
                    <span className="text-lg font-semibold text-foreground">{Number(day.date.slice(8))}</span>
                    <span className={`mt-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${style.className}`} title={day.holidayName ?? undefined}>
                      {label}
                    </span>
                    <span className={`mt-1.5 text-sm tabular-nums ${hasSessions ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                      {hoursMinutes(seconds)}
                    </span>
                    {hasSessions && !month && (
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        {formatTime(day.firstClockInAt!, data.timeZone)}–{day.isOpen ? "now" : formatTime(day.lastClockOutAt!, data.timeZone)}
                      </span>
                    )}
                  </>
                );
                const box = `flex h-full w-full flex-col items-center justify-start gap-0 whitespace-normal rounded-lg border px-1 py-2.5 text-center ${
                  isToday ? "border-info bg-info-subtle/40" : "border-border"
                }`;
                return (
                  <li
                    key={day.date}
                    // The first of the month sits under its weekday; the rest follow on.
                    style={index === 0 ? { gridColumnStart: weekdayOf(day.date) + 1 } : undefined}
                    className={matchesFilter(day, filter) ? undefined : "opacity-35"}
                  >
                    {hasSessions ? (
                      <Button
                        variant="ghost"
                        type="button"
                        aria-pressed={selected === day.date}
                        aria-label={`${formatDateOnly(day.date, { weekday: "long" })}: ${label}, ${formatDuration(seconds)} worked. Show sessions`}
                        onClick={() => setSelected((s) => (s === day.date ? null : day.date))}
                        className={`${box} hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info ${
                          selected === day.date ? "ring-2 ring-info" : ""
                        }`}
                      >
                        {content}
                      </Button>
                    ) : (
                      <div className={box}>{content}</div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          {chosen && (
            <div className="rounded-lg border border-border bg-muted px-3 py-2.5 text-sm">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-foreground">{formatDateOnly(chosen.date, { weekday: "long" })}</span>
                <span className="text-muted-foreground">
                  Total <strong className="font-semibold text-foreground">{formatDuration(worked(chosen))}</strong>
                </span>
              </div>
              <ul className="space-y-1">
                {chosen.sessions.map((s, i) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 text-foreground">
                    <span>
                      <span className="mr-2 text-xs text-muted-foreground">Session {i + 1}</span>
                      {formatTime(s.clockInAt, s.timezoneAtClockIn)} – {s.clockOutAt ? formatTime(s.clockOutAt, s.timezoneAtClockIn) : "still clocked in"}
                      {s.autoClockedOutAt && <span className="ml-1.5 rounded bg-warning-subtle px-1.5 py-0.5 text-[11px] font-medium text-warning">Auto</span>}
                    </span>
                    <span className="tabular-nums text-muted-foreground">{s.durationSeconds != null ? formatDuration(s.durationSeconds) : "—"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(filterable || (canSelect && !chosen)) && (
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              {filterable && (
                <p role="status" className="text-sm font-medium tabular-nums text-foreground">
                  {summariseDays(data.days, filter, worked)}
                </p>
              )}
              {canSelect && !chosen && <p className="text-xs text-muted-foreground">Select a day to see each clock-in and clock-out.</p>}
            </div>
          )}
        </>
      ) : null}
    </Card>
  );
}
