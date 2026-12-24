import { describe, expect, it } from "vitest";
import {
  addDaysISO,
  calculateGanttBar,
  calculateGanttWindow,
  diffDaysISO,
  isTaskDueToday,
  isTaskOverdue,
} from "../src/core/ganttMath";

describe("ganttMath", () => {
  const TODAY = "2026-12-24";
  const DONE = ["完了", "done", "Closed"];

  describe("date helpers", () => {
    it("adds and diffs ISO dates across year boundaries", () => {
      expect(addDaysISO("2026-12-28", 7)).toBe("2027-01-04");
      expect(diffDaysISO("2026-12-24", "2027-01-04")).toBe(11);
    });
  });

  describe("overdue & due-today detection", () => {
    it("marks past due unfinished tasks as overdue", () => {
      expect(isTaskOverdue({ dueDate: "2026-12-23", status: "処理中" }, TODAY, DONE)).toBe(true);
      expect(isTaskOverdue({ dueDate: "2026-12-24", status: "処理中" }, TODAY, DONE)).toBe(false);
      expect(isTaskOverdue({ dueDate: "2026-12-20", status: "処理済み" }, TODAY, DONE)).toBe(false);
      expect(isTaskOverdue({ dueDate: "2026-12-20", status: "完了" }, TODAY, DONE)).toBe(false);
      expect(isTaskOverdue({ dueDate: null, status: "未対応" }, TODAY, DONE)).toBe(false);
    });

    it("detects due-today tasks excluding resolved/done", () => {
      expect(isTaskDueToday({ dueDate: TODAY, status: "未対応" }, TODAY, DONE)).toBe(true);
      expect(isTaskDueToday({ dueDate: TODAY, status: "完了" }, TODAY, DONE)).toBe(false);
    });
  });

  describe("calculateGanttWindow", () => {
    it("creates 14/30/90 day windows containing today when offset is 0", () => {
      const w14 = calculateGanttWindow(TODAY, 14, 0);
      expect(w14.days).toHaveLength(14);
      expect(w14.startDateISO).toBe("2026-12-19");
      expect(w14.todayIndex).toBe(5);
      expect(w14.dayWidth).toBe(44);
      expect(w14.todayLeftPx).toBe(5 * 44 + 22);

      const w30 = calculateGanttWindow(TODAY, 30, 0);
      expect(w30.days).toHaveLength(30);
      expect(w30.dayWidth).toBe(30);

      const w90 = calculateGanttWindow(TODAY, 90, 0);
      expect(w90.days).toHaveLength(90);
      expect(w90.dayWidth).toBe(16);
    });

    it("shifts window according to offsetDays", () => {
      const shifted = calculateGanttWindow(TODAY, 14, 30);
      expect(shifted.todayIndex).toBe(-1);
      expect(shifted.todayLeftPx).toBeNull();
    });
  });

  describe("calculateGanttBar", () => {
    const windowStart = "2026-12-19";
    const totalDays = 14;
    const dayWidth = 44;

    it("returns undated when both dates are missing", () => {
      expect(
        calculateGanttBar({ startDate: null, dueDate: null }, windowStart, totalDays, dayWidth)
      ).toEqual({ kind: "undated" });
    });

    it("returns milestone when only startDate or dueDate is set", () => {
      const ms = calculateGanttBar(
        { startDate: null, dueDate: "2026-12-24" },
        windowStart,
        totalDays,
        dayWidth
      );
      expect(ms.kind).toBe("milestone");
      if (ms.kind === "milestone") {
        expect(ms.visible).toBe(true);
        expect(ms.dateISO).toBe("2026-12-24");
        expect(ms.leftPx).toBe(5 * dayWidth + dayWidth / 2 - 10);
      }

      const outAfter = calculateGanttBar(
        { startDate: "2027-02-01", dueDate: null },
        windowStart,
        totalDays,
        dayWidth
      );
      expect(outAfter.kind).toBe("milestone");
      if (outAfter.kind === "milestone") {
        expect(outAfter.visible).toBe(false);
        expect(outAfter.outOfRange).toBe("after");
      }
    });

    it("calculates range bar width, clipping, and reversed dates safely", () => {
      const bar = calculateGanttBar(
        { startDate: "2026-12-20", dueDate: "2026-12-23" },
        windowStart,
        totalDays,
        dayWidth
      );
      expect(bar.kind).toBe("range");
      if (bar.kind === "range") {
        expect(bar.visible).toBe(true);
        expect(bar.leftPx).toBe(1 * dayWidth + 2);
        expect(bar.widthPx).toBe(4 * dayWidth - 4);
        expect(bar.clippedStart).toBe(false);
        expect(bar.clippedEnd).toBe(false);
      }

      const clipped = calculateGanttBar(
        { startDate: "2026-12-10", dueDate: "2026-12-20" },
        windowStart,
        totalDays,
        dayWidth
      );
      expect(clipped.kind).toBe("range");
      if (clipped.kind === "range") {
        expect(clipped.visible).toBe(true);
        expect(clipped.clippedStart).toBe(true);
        expect(clipped.leftPx).toBe(2);
      }

      const reversed = calculateGanttBar(
        { startDate: "2026-12-23", dueDate: "2026-12-20" },
        windowStart,
        totalDays,
        dayWidth
      );
      expect(reversed.kind).toBe("range");
      if (reversed.kind === "range") {
        expect(reversed.startDateISO).toBe("2026-12-20");
        expect(reversed.endDateISO).toBe("2026-12-23");
      }
    });

    it("flags out-of-range tasks before and after the window", () => {
      const before = calculateGanttBar(
        { startDate: "2026-12-01", dueDate: "2026-12-05" },
        windowStart,
        totalDays,
        dayWidth
      );
      expect(before.kind === "range" && before.outOfRange).toBe("before");

      const after = calculateGanttBar(
        { startDate: "2027-01-10", dueDate: "2027-01-20" },
        windowStart,
        totalDays,
        dayWidth
      );
      expect(after.kind === "range" && after.outOfRange).toBe("after");
    });
  });
});
