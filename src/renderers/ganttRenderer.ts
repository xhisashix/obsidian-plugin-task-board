import { calculateGanttBar, calculateGanttWindow, isTaskOverdue } from "../core/ganttMath";
import { groupTasksByProject, orderWithHierarchy, sortTasks } from "../core/taskFilters";
import type { TaskFilterState, TaskItem } from "../core/types";
import { getStatusKind } from "./tableRenderer";

const DAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"];

function formatTaskMetaSuffix(task: TaskItem): string {
  const parts: string[] = [];
  if (task.categories.length > 0) {
    parts.push(`[カテゴリ: ${task.categories.join(", ")}]`);
  }
  if (task.milestones.length > 0) {
    parts.push(`[マイルストーン: ${task.milestones.join(", ")}]`);
  }
  return parts.length > 0 ? ` ${parts.join(" ")}` : "";
}

export interface GanttRendererCallbacks {
  onToggleProjectCollapse(projectName: string): void;
  onOpenTask(task: TaskItem): void;
  onPreviewTask(task: TaskItem): void;
  onHoverTask(task: TaskItem, event: MouseEvent, targetEl: HTMLElement): void;
}

export interface GanttRenderResult {
  scrollContainer: HTMLElement | null;
  todayLeftPx: number | null;
}

export function renderGanttView(
  container: HTMLElement,
  tasks: TaskItem[],
  state: TaskFilterState,
  todayISO: string,
  doneStatuses: string[],
  callbacks: GanttRendererCallbacks
): GanttRenderResult {
  container.empty();

  if (tasks.length === 0) {
    container.createDiv({
      text: "条件に一致するタスクがありません。",
      cls: "tb-empty",
    });
    return { scrollContainer: null, todayLeftPx: null };
  }

  const ganttWindow = calculateGanttWindow(todayISO, state.ganttRange, state.ganttOffsetDays);
  const { startDateISO, totalDays, dayWidth, timelineWidth, days, todayLeftPx } = ganttWindow;
  const isCompact = state.ganttRange === 90;

  const root = container.createDiv({ cls: "tb-gantt" });

  // 左ペイン
  const leftPane = root.createDiv({ cls: "tb-gantt-left" });
  leftPane.createDiv({
    text: "プロジェクト / タスク（クリックでプレビュー / 📄 で開く）",
    cls: "tb-gantt-left-header",
  });

  // 右ペイン
  const scrollContainer = root.createDiv({ cls: "tb-gantt-scroll" });
  const canvas = scrollContainer.createDiv({ cls: "tb-gantt-canvas" });
  canvas.style.width = `${timelineWidth}px`;

  // 日付ヘッダー
  const timelineHeader = canvas.createDiv({ cls: "tb-gantt-timeline-header" });
  timelineHeader.style.width = `${timelineWidth}px`;

  for (let i = 0; i < days.length; i++) {
    const cell = days[i];
    const cellClasses = ["tb-gantt-day-header"];
    if (cell.isWeekend) cellClasses.push("tb-gantt-weekend");
    if (cell.isToday) cellClasses.push("tb-gantt-day-today");

    const dayEl = timelineHeader.createDiv({
      cls: cellClasses.join(" "),
      attr: { title: `${cell.iso} (${DAY_NAMES[cell.dayOfWeek]})` },
    });
    dayEl.style.width = `${dayWidth}px`;

    if (isCompact) {
      const showLabel = i === 0 || cell.day === 1 || cell.dayOfWeek === 1;
      const topLabel = cell.day === 1 || i === 0 ? `${cell.month}/${cell.day}` : showLabel ? `${cell.day}` : "";
      dayEl.createSpan({ text: topLabel, cls: "tb-gantt-day-num-compact" });
    } else {
      const dateLabel = i === 0 || cell.day === 1 ? `${cell.month}/${cell.day}` : `${cell.day}`;
      dayEl.createSpan({ text: dateLabel, cls: "tb-gantt-day-num" });
      dayEl.createSpan({ text: DAY_NAMES[cell.dayOfWeek], cls: "tb-gantt-day-dow" });
    }
  }

  if (todayLeftPx !== null) {
    const todayBadge = timelineHeader.createSpan({
      text: "今日",
      cls: "tb-gantt-today-badge",
    });
    todayBadge.style.left = `${todayLeftPx}px`;
  }

  // タイムライン本体
  const timelineBody = canvas.createDiv({ cls: "tb-gantt-timeline-body" });
  timelineBody.style.width = `${timelineWidth}px`;

  if (todayLeftPx !== null) {
    const todayLine = timelineBody.createDiv({ cls: "tb-gantt-today-line" });
    todayLine.style.left = `${todayLeftPx}px`;
  }

  const appendGridBackground = (rowEl: HTMLElement): void => {
    const bg = rowEl.createDiv({ cls: "tb-gantt-grid-bg" });
    for (const cell of days) {
      const col = bg.createDiv({
        cls: cell.isWeekend ? "tb-gantt-grid-col tb-gantt-weekend" : "tb-gantt-grid-col",
      });
      col.style.width = `${dayWidth}px`;
    }
  };

  const sortedTasks = sortTasks(tasks, state.sortKey, state.sortAsc);
  const groups = groupTasksByProject(sortedTasks);

  for (const [projectName, list] of groups.entries()) {
    const isCollapsed = Boolean(state.collapsedProjects[projectName]);
    const hasBacklog = list.some((t) => t.source === "backlog");

    // グループ行（左）
    const leftGroup = leftPane.createDiv({ cls: "tb-gantt-group-row" });
    leftGroup.addEventListener("click", () => callbacks.onToggleProjectCollapse(projectName));
    leftGroup.createSpan({ text: isCollapsed ? "▸" : "▾", cls: "tb-group-caret" });
    leftGroup.createSpan({ text: projectName, cls: "tb-gantt-group-name" });
    leftGroup.createSpan({
      text: hasBacklog ? "Backlog" : "手動",
      cls: hasBacklog ? "tb-badge tb-badge-backlog" : "tb-badge tb-badge-manual",
    });

    // グループ行（右）
    const rightGroup = timelineBody.createDiv({ cls: "tb-gantt-group-row-right" });
    rightGroup.style.width = `${timelineWidth}px`;
    appendGridBackground(rightGroup);

    if (isCollapsed) continue;

    const ordered = orderWithHierarchy(list);
    for (const { task, isChild, depth } of ordered) {
      const overdue = isTaskOverdue(task, todayISO, doneStatuses);

      // タスク行（左）
      const leftRow = leftPane.createDiv({
        cls: "tb-gantt-task-row",
        attr: { "data-task-id": task.id },
      });
      leftRow.addEventListener("click", () => callbacks.onPreviewTask(task));
      leftRow.addEventListener("mouseover", (event) => {
        if (event.target instanceof HTMLElement && event.target.closest(".tb-open-note-btn")) {
          return;
        }
        callbacks.onHoverTask(task, event, leftRow);
      });

      if (isChild) {
        const arrow = leftRow.createSpan({ text: "↳", cls: "tb-child-arrow tb-gantt-child-arrow" });
        if (depth > 1) {
          arrow.style.paddingLeft = `${(depth - 1) * 10}px`;
        }
      }

      if (task.issueKey) {
        leftRow.createSpan({ text: task.issueKey, cls: "tb-issue-key tb-gantt-key" });
      } else {
        leftRow.createSpan({
          cls: "tb-manual-dot",
          attr: { title: "手動タスク" },
        });
      }

      const metaSuffix = formatTaskMetaSuffix(task);

      leftRow.createSpan({
        text: task.title,
        cls: overdue ? "tb-gantt-task-title tb-text-overdue" : "tb-gantt-task-title",
        attr: { title: `${task.title}${metaSuffix}` },
      });

      const openNoteBtn = leftRow.createEl("button", {
        type: "button",
        text: "📄",
        cls: "tb-open-note-btn tb-gantt-open-btn",
        attr: { title: "ノートを開く", "aria-label": `${task.title} を開く` },
      });
      openNoteBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        callbacks.onOpenTask(task);
      });

      // タスク行（右）
      const rightRow = timelineBody.createDiv({ cls: "tb-gantt-task-row-right" });
      rightRow.style.width = `${timelineWidth}px`;
      appendGridBackground(rightRow);

      const geometry = calculateGanttBar(task, startDateISO, totalDays, dayWidth);
      const statusKind = getStatusKind(task.status);

      if (geometry.kind === "range") {
        if (geometry.visible) {
          const barClasses = ["tb-gantt-bar", `tb-bar-${statusKind}`];
          if (overdue) barClasses.push("tb-bar-overdue");
          if (geometry.clippedStart) barClasses.push("tb-bar-clipped-start");
          if (geometry.clippedEnd) barClasses.push("tb-bar-clipped-end");

          const bar = rightRow.createEl("button", {
            type: "button",
            cls: barClasses.join(" "),
            attr: {
              title: `${task.title} (${geometry.startDateISO} 〜 ${geometry.endDateISO}) [${task.status}]${metaSuffix}`,
            },
          });
          bar.style.left = `${geometry.leftPx}px`;
          bar.style.width = `${geometry.widthPx}px`;
          bar.createSpan({ text: task.status, cls: "tb-gantt-bar-label" });
          bar.addEventListener("click", () => callbacks.onPreviewTask(task));
          bar.addEventListener("mouseover", (event) => {
            callbacks.onHoverTask(task, event, bar);
          });
        } else {
          const indicator = rightRow.createEl("button", {
            type: "button",
            cls:
              geometry.outOfRange === "before"
                ? "tb-gantt-out-of-range tb-out-before"
                : "tb-gantt-out-of-range tb-out-after",
            text:
              geometry.outOfRange === "before"
                ? `← 期間外 (${geometry.startDateISO}〜${geometry.endDateISO})`
                : `期間外 (${geometry.startDateISO}〜${geometry.endDateISO}) →`,
            attr: {
              title: `${task.title} (${geometry.startDateISO} 〜 ${geometry.endDateISO})${metaSuffix}`,
            },
          });
          indicator.addEventListener("click", () => callbacks.onPreviewTask(task));
          indicator.addEventListener("mouseover", (event) => {
            callbacks.onHoverTask(task, event, indicator);
          });
        }
      } else if (geometry.kind === "milestone") {
        if (geometry.visible) {
          const marker = rightRow.createEl("button", {
            type: "button",
            text: "◆",
            cls: overdue ? "tb-gantt-milestone tb-milestone-overdue" : "tb-gantt-milestone",
            attr: {
              title: `${task.title} (${geometry.dateISO}) [${task.status}]${metaSuffix}`,
            },
          });
          marker.style.left = `${geometry.leftPx}px`;
          marker.addEventListener("click", () => callbacks.onPreviewTask(task));
          marker.addEventListener("mouseover", (event) => {
            callbacks.onHoverTask(task, event, marker);
          });
        } else {
          const indicator = rightRow.createEl("button", {
            type: "button",
            cls:
              geometry.outOfRange === "before"
                ? "tb-gantt-out-of-range tb-out-before"
                : "tb-gantt-out-of-range tb-out-after",
            text:
              geometry.outOfRange === "before"
                ? `← ◆ 期間外 (${geometry.dateISO})`
                : `◆ 期間外 (${geometry.dateISO}) →`,
            attr: { title: `${task.title} (${geometry.dateISO})${metaSuffix}` },
          });
          indicator.addEventListener("click", () => callbacks.onPreviewTask(task));
          indicator.addEventListener("mouseover", (event) => {
            callbacks.onHoverTask(task, event, indicator);
          });
        }
      } else {
        rightRow.createSpan({
          text: "日程未設定",
          cls: "tb-gantt-undated",
        });
      }
    }
  }

  return { scrollContainer, todayLeftPx };
}
