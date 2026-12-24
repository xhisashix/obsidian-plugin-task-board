import { isResolvedOrDoneStatus } from "./taskFilters";
import type { GanttRangeDays, TaskItem } from "./types";

const MS_PER_DAY = 86_400_000;

export function getTodayISO(now: Date = new Date()): string {
  const y = String(now.getFullYear()).padStart(4, "0");
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseISODateUTC(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatISODateUTC(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysISO(iso: string, days: number): string {
  const date = parseISODateUTC(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return formatISODateUTC(date);
}

export function diffDaysISO(fromISO: string, toISO: string): number {
  const fromMs = parseISODateUTC(fromISO).getTime();
  const toMs = parseISODateUTC(toISO).getTime();
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

export function getDayOfWeekISO(iso: string): number {
  return parseISODateUTC(iso).getUTCDay();
}

export function isTaskOverdue(
  task: Pick<TaskItem, "dueDate" | "status">,
  todayISO: string,
  doneStatuses: string[]
): boolean {
  if (!task.dueDate) return false;
  if (isResolvedOrDoneStatus(task.status, doneStatuses)) return false;
  return task.dueDate < todayISO;
}

export function isTaskDueToday(
  task: Pick<TaskItem, "dueDate" | "status">,
  todayISO: string,
  doneStatuses: string[]
): boolean {
  if (!task.dueDate) return false;
  if (isResolvedOrDoneStatus(task.status, doneStatuses)) return false;
  return task.dueDate === todayISO;
}

export function getGanttDayWidth(rangeDays: GanttRangeDays): number {
  if (rangeDays === 14) return 44;
  if (rangeDays === 30) return 30;
  return 16;
}

export function getGanttLeadDays(rangeDays: GanttRangeDays): number {
  if (rangeDays === 14) return 5;
  if (rangeDays === 30) return 10;
  return 14;
}

export interface GanttDayCell {
  iso: string;
  month: number;
  day: number;
  dayOfWeek: number;
  isWeekend: boolean;
  isToday: boolean;
}

export interface GanttWindow {
  startDateISO: string;
  endDateISO: string;
  totalDays: number;
  dayWidth: number;
  timelineWidth: number;
  days: GanttDayCell[];
  todayIndex: number;
  todayLeftPx: number | null;
}

export function calculateGanttWindow(
  todayISO: string,
  rangeDays: GanttRangeDays,
  offsetDays: number = 0
): GanttWindow {
  const leadDays = getGanttLeadDays(rangeDays);
  const startDateISO = addDaysISO(todayISO, -leadDays + offsetDays);
  const endDateISO = addDaysISO(startDateISO, rangeDays - 1);
  const dayWidth = getGanttDayWidth(rangeDays);
  const days: GanttDayCell[] = [];

  for (let i = 0; i < rangeDays; i++) {
    const iso = addDaysISO(startDateISO, i);
    const date = parseISODateUTC(iso);
    const dayOfWeek = date.getUTCDay();
    days.push({
      iso,
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      dayOfWeek,
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
      isToday: iso === todayISO,
    });
  }

  const todayIndex = days.findIndex((cell) => cell.isToday);
  return {
    startDateISO,
    endDateISO,
    totalDays: rangeDays,
    dayWidth,
    timelineWidth: rangeDays * dayWidth,
    days,
    todayIndex,
    todayLeftPx: todayIndex >= 0 ? todayIndex * dayWidth + dayWidth / 2 : null,
  };
}

export type GanttBarGeometry =
  | { kind: "undated" }
  | {
      kind: "milestone";
      dateISO: string;
      visible: boolean;
      leftPx: number;
      outOfRange: "before" | "after" | null;
    }
  | {
      kind: "range";
      startDateISO: string;
      endDateISO: string;
      visible: boolean;
      leftPx: number;
      widthPx: number;
      clippedStart: boolean;
      clippedEnd: boolean;
      outOfRange: "before" | "after" | null;
    };

export function calculateGanttBar(
  task: Pick<TaskItem, "startDate" | "dueDate">,
  windowStartISO: string,
  totalDays: number,
  dayWidth: number
): GanttBarGeometry {
  const hasStart = task.startDate !== null;
  const hasDue = task.dueDate !== null;

  if (!hasStart && !hasDue) {
    return { kind: "undated" };
  }

  if (hasStart !== hasDue) {
    const dateISO = (task.dueDate ?? task.startDate) as string;
    const dayIdx = diffDaysISO(windowStartISO, dateISO);
    if (dayIdx < 0) {
      return { kind: "milestone", dateISO, visible: false, leftPx: 0, outOfRange: "before" };
    }
    if (dayIdx >= totalDays) {
      return {
        kind: "milestone",
        dateISO,
        visible: false,
        leftPx: totalDays * dayWidth,
        outOfRange: "after",
      };
    }
    return {
      kind: "milestone",
      dateISO,
      visible: true,
      leftPx: dayIdx * dayWidth + dayWidth / 2 - 10,
      outOfRange: null,
    };
  }

  let startDateISO = task.startDate as string;
  let endDateISO = task.dueDate as string;
  if (startDateISO > endDateISO) {
    [startDateISO, endDateISO] = [endDateISO, startDateISO];
  }

  const startIdx = diffDaysISO(windowStartISO, startDateISO);
  const endIdx = diffDaysISO(windowStartISO, endDateISO);

  if (endIdx < 0) {
    return {
      kind: "range",
      startDateISO,
      endDateISO,
      visible: false,
      leftPx: 0,
      widthPx: 0,
      clippedStart: true,
      clippedEnd: false,
      outOfRange: "before",
    };
  }
  if (startIdx >= totalDays) {
    return {
      kind: "range",
      startDateISO,
      endDateISO,
      visible: false,
      leftPx: totalDays * dayWidth,
      widthPx: 0,
      clippedStart: false,
      clippedEnd: true,
      outOfRange: "after",
    };
  }

  const clampedStart = Math.max(0, startIdx);
  const clampedEnd = Math.min(totalDays - 1, endIdx);
  const leftPx = clampedStart * dayWidth + 2;
  const widthPx = Math.max(dayWidth - 4, (clampedEnd - clampedStart + 1) * dayWidth - 4);

  return {
    kind: "range",
    startDateISO,
    endDateISO,
    visible: true,
    leftPx,
    widthPx,
    clippedStart: startIdx < 0,
    clippedEnd: endIdx >= totalDays,
    outOfRange: null,
  };
}
