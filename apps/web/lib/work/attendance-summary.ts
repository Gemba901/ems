import type { AttendanceWeekDay } from "@/services/work.service";
import { formatDuration, formatMinutes } from "./format";

export type DayFilter = "ALL" | "PRESENT" | "ON_TIME" | "LATE" | "ABSENT" | "LEAVE" | "OFF";

export const DAY_FILTER_LABELS: Record<DayFilter, string> = {
  ALL: "All days",
  PRESENT: "Present",
  ON_TIME: "On time",
  LATE: "Late",
  ABSENT: "Absent",
  LEAVE: "On leave",
  OFF: "Days off and holidays",
};

// Work on a day off or holiday is neither on time nor late.
const onWorkingDay = (day: AttendanceWeekDay) => day.status === "PRESENT" && day.dayType === "WORKING";

export const isLate = (day: AttendanceWeekDay) => onWorkingDay(day) && day.lateMinutes > 0;

const MATCHES: Record<DayFilter, (day: AttendanceWeekDay) => boolean> = {
  ALL: () => true,
  PRESENT: (day) => day.status === "PRESENT",
  ON_TIME: (day) => onWorkingDay(day) && day.lateMinutes === 0,
  LATE: isLate,
  ABSENT: (day) => day.status === "ABSENT",
  LEAVE: (day) => day.status === "LEAVE",
  OFF: (day) => day.dayType !== "WORKING",
};

export function matchesFilter(day: AttendanceWeekDay, filter: DayFilter): boolean {
  return MATCHES[filter](day);
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** One line for the days the filter keeps, e.g. "3 late days · 12m late on average · 23h 10m worked". */
export function summariseDays(days: AttendanceWeekDay[], filter: DayFilter, worked: (day: AttendanceWeekDay) => number): string {
  const count = (f: DayFilter) => days.filter((day) => matchesFilter(day, f)).length;
  const kept = days.filter((day) => matchesFilter(day, filter));
  const hours = `${formatDuration(kept.reduce((sum, day) => sum + worked(day), 0))} worked`;

  switch (filter) {
    case "ALL": {
      const absent = count("ABSENT");
      const leave = count("LEAVE");
      return [
        `${plural(count("PRESENT"), "day")} present`,
        `${count("ON_TIME")} on time`,
        `${count("LATE")} late`,
        ...(absent ? [`${absent} absent`] : []),
        ...(leave ? [`${leave} on leave`] : []),
        hours,
      ].join(" · ");
    }
    case "PRESENT":
      return `${plural(kept.length, "day")} present · ${hours}`;
    case "ON_TIME":
      return `${plural(kept.length, "day")} on time · ${hours}`;
    case "LATE": {
      if (kept.length === 0) return "0 late days";
      const average = Math.round(kept.reduce((sum, day) => sum + day.lateMinutes, 0) / kept.length);
      return `${plural(kept.length, "late day")} · ${formatMinutes(average)} late on average · ${hours}`;
    }
    case "ABSENT":
      return `${plural(kept.length, "day")} absent`;
    case "LEAVE":
      return `${plural(kept.length, "day")} on leave`;
    case "OFF": {
      const workedOn = kept.filter((day) => day.status === "PRESENT").length;
      return [
        plural(kept.length, "day off", "days off"),
        ...(workedOn ? [`${workedOn} worked`, hours] : []),
      ].join(" · ");
    }
  }
}
