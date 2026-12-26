import { isTaskDueToday, isTaskOverdue } from "../core/ganttMath";
import { groupTasksByProject, orderWithHierarchy, sortTasks } from "../core/taskFilters";
import type { SortKey, TaskFilterState, TaskItem } from "../core/types";

export interface TableRendererCallbacks {
  onToggleSort(sortKey: SortKey): void;
  onToggleProjectCollapse(projectName: string): void;
  onOpenTask(task: TaskItem): void;
  onPreviewTask(task: TaskItem): void;
  onHoverTask(task: TaskItem, event: MouseEvent, targetEl: HTMLElement): void;
}

export function getStatusKind(status: string): "todo" | "progress" | "resolved" | "done" {
  const normalized = status.trim().toLowerCase();
  if (normalized === "処理中" || normalized === "in progress") return "progress";
  if (normalized === "処理済み" || normalized === "resolved") return "resolved";
  if (normalized === "完了" || normalized === "done" || normalized === "closed") return "done";
  return "todo";
}

function isSafeExternalUrl(rawUrl: string | null): rawUrl is string {
  if (!rawUrl) return false;
  return /^https?:\/\//i.test(rawUrl.trim());
}

function appendPriorityBadge(cell: HTMLElement, priority: string): void {
  const trimmed = priority.trim();
  if (!trimmed) {
    cell.createSpan({ text: "—", cls: "tb-muted" });
    return;
  }
  const lower = trimmed.toLowerCase();
  if (trimmed === "高" || trimmed === "最優先" || lower === "high" || lower === "urgent") {
    cell.createSpan({ text: `▲ ${trimmed}`, cls: "tb-priority-high" });
  } else if (trimmed === "中" || lower === "medium" || lower === "normal") {
    cell.createSpan({ text: `● ${trimmed}`, cls: "tb-priority-medium" });
  } else if (trimmed === "低" || lower === "low") {
    cell.createSpan({ text: `▼ ${trimmed}`, cls: "tb-priority-low" });
  } else {
    cell.createSpan({ text: trimmed });
  }
}

function appendTagList(cell: HTMLElement, values: string[], chipClass: string): void {
  if (values.length === 0) {
    cell.createSpan({ text: "—", cls: "tb-muted" });
    return;
  }
  const wrap = cell.createDiv({ cls: "tb-tag-list" });
  for (const value of values) {
    wrap.createSpan({ text: value, cls: chipClass });
  }
}

export function renderTableView(
  container: HTMLElement,
  tasks: TaskItem[],
  state: TaskFilterState,
  todayISO: string,
  doneStatuses: string[],
  callbacks: TableRendererCallbacks
): void {
  container.empty();

  const sorted = sortTasks(tasks, state.sortKey, state.sortAsc);
  if (sorted.length === 0) {
    container.createDiv({
      text: "条件に一致するタスクがありません。",
      cls: "tb-empty",
    });
    return;
  }

  const scrollWrap = container.createDiv({ cls: "tb-table-wrap" });
  const table = scrollWrap.createEl("table", { cls: "tb-table" });
  const thead = table.createEl("thead");
  const headerRow = thead.createEl("tr");

  const columns: Array<{ label: string; sortKey?: SortKey; align?: "center" }> = [
    { label: "プロジェクト" },
    { label: "キー" },
    { label: "タイトル" },
    { label: "ステータス", sortKey: "status" },
    { label: "優先度", sortKey: "priority" },
    { label: "担当者" },
    { label: "カテゴリ" },
    { label: "マイルストーン" },
    { label: "開始日", sortKey: "startDate" },
    { label: "期限日", sortKey: "dueDate" },
    { label: "リンク", align: "center" },
  ];

  for (const col of columns) {
    const th = headerRow.createEl("th", {
      cls: col.align === "center" ? "tb-th tb-th-center" : "tb-th",
    });
    if (col.sortKey) {
      const sortKey = col.sortKey;
      th.addClass("tb-th-sortable");
      th.createSpan({ text: col.label });
      const active = state.sortKey === sortKey;
      th.createSpan({
        text: active ? (state.sortAsc ? " ↑" : " ↓") : " ↕",
        cls: active ? "tb-sort-active" : "tb-sort-idle",
      });
      th.addEventListener("click", () => callbacks.onToggleSort(sortKey));
    } else {
      th.setText(col.label);
    }
  }

  const tbody = table.createEl("tbody");

  const appendTaskRow = (task: TaskItem, isChild: boolean, depth: number): void => {
    const overdue = isTaskOverdue(task, todayISO, doneStatuses);
    const dueToday = isTaskDueToday(task, todayISO, doneStatuses);

    const tr = tbody.createEl("tr", {
      cls: "tb-task-row",
      attr: { "data-task-id": task.id },
    });
    tr.addEventListener("click", () => callbacks.onPreviewTask(task));

    // プロジェクト
    tr.createEl("td", {
      text: task.projectName,
      cls: "tb-td tb-td-project",
    });

    // キー
    const keyTd = tr.createEl("td", { cls: "tb-td tb-td-nowrap" });
    if (task.issueKey) {
      keyTd.createSpan({ text: task.issueKey, cls: "tb-issue-key" });
    } else {
      keyTd.createSpan({ text: "手動", cls: "tb-badge tb-badge-manual" });
    }

    // タイトル
    const titleTd = tr.createEl("td", { cls: "tb-td tb-td-title" });
    titleTd.addEventListener("mouseover", (event) => {
      if (event.target instanceof HTMLElement && event.target.closest(".tb-open-note-btn")) {
        return;
      }
      callbacks.onHoverTask(task, event, titleTd);
    });
    const titleInner = titleTd.createDiv({ cls: "tb-title-inner" });
    const titleTextWrap = titleInner.createDiv({ cls: "tb-title-text-wrap" });
    if (isChild) {
      const indentSpan = titleTextWrap.createSpan({ text: "↳ ", cls: "tb-child-arrow" });
      if (depth > 1) {
        indentSpan.style.paddingLeft = `${(depth - 1) * 12}px`;
      }
    }
    titleTextWrap.createSpan({ text: task.title, cls: "tb-task-title-text" });
    if (overdue) {
      titleTextWrap.createSpan({ text: "期限切れ", cls: "tb-badge-overdue" });
    } else if (dueToday) {
      titleTextWrap.createSpan({ text: "本日期限", cls: "tb-badge-due-today" });
    }
    const openNoteBtn = titleInner.createEl("button", {
      type: "button",
      text: "📄",
      cls: "tb-open-note-btn",
      attr: { title: "ノートを開く", "aria-label": `${task.title} を開く` },
    });
    openNoteBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      callbacks.onOpenTask(task);
    });

    // ステータス
    const statusTd = tr.createEl("td", { cls: "tb-td tb-td-nowrap" });
    const statusKind = getStatusKind(task.status);
    statusTd.createSpan({
      text: task.status,
      cls: `tb-status-pill tb-status-${statusKind}`,
    });

    // 優先度
    const prioTd = tr.createEl("td", { cls: "tb-td tb-td-nowrap" });
    appendPriorityBadge(prioTd, task.priority);

    // 担当者
    tr.createEl("td", {
      text: task.assignee || "—",
      cls: task.assignee ? "tb-td tb-td-nowrap" : "tb-td tb-td-nowrap tb-muted",
    });

    // カテゴリ
    const categoryTd = tr.createEl("td", { cls: "tb-td tb-td-tags" });
    appendTagList(categoryTd, task.categories, "tb-tag-chip");

    // マイルストーン
    const milestoneTd = tr.createEl("td", { cls: "tb-td tb-td-tags" });
    appendTagList(milestoneTd, task.milestones, "tb-tag-chip tb-tag-milestone");

    // 開始日
    tr.createEl("td", {
      text: task.startDate ?? "—",
      cls: "tb-td tb-td-date tb-muted",
    });

    // 期限日
    const dueClasses = ["tb-td", "tb-td-date"];
    if (overdue) dueClasses.push("tb-text-overdue");
    else if (dueToday) dueClasses.push("tb-text-due-today");
    tr.createEl("td", {
      text: task.dueDate ?? "—",
      cls: dueClasses.join(" "),
    });

    // リンク
    const linkTd = tr.createEl("td", { cls: "tb-td tb-td-center" });
    if (isSafeExternalUrl(task.url)) {
      const anchor = linkTd.createEl("a", {
        text: "🔗",
        cls: "tb-external-link",
        attr: {
          href: task.url,
          target: "_blank",
          rel: "noopener noreferrer",
          title: `外部ブラウザで開く: ${task.url}`,
        },
      });
      anchor.addEventListener("click", (event) => {
        event.stopPropagation();
      });
    } else {
      linkTd.createSpan({ text: "—", cls: "tb-muted" });
    }
  };

  if (state.groupByProject) {
    const groups = groupTasksByProject(sorted);
    for (const [projectName, list] of groups.entries()) {
      const isCollapsed = Boolean(state.collapsedProjects[projectName]);
      const hasBacklog = list.some((t) => t.source === "backlog");

      const groupRow = tbody.createEl("tr", { cls: "tb-group-row" });
      groupRow.addEventListener("click", () => callbacks.onToggleProjectCollapse(projectName));

      const groupCell = groupRow.createEl("td", {
        cls: "tb-group-cell",
        attr: { colspan: "11" },
      });
      groupCell.createSpan({
        text: isCollapsed ? "▸" : "▾",
        cls: "tb-group-caret",
      });
      groupCell.createSpan({ text: projectName, cls: "tb-group-name" });
      groupCell.createSpan({ text: `(${list.length}件)`, cls: "tb-group-count" });
      groupCell.createSpan({
        text: hasBacklog ? "Backlog" : "手動",
        cls: hasBacklog ? "tb-badge tb-badge-backlog" : "tb-badge tb-badge-manual",
      });

      if (!isCollapsed) {
        const ordered = orderWithHierarchy(list);
        for (const item of ordered) {
          appendTaskRow(item.task, item.isChild, item.depth);
        }
      }
    }
  } else {
    for (const task of sorted) {
      appendTaskRow(task, false, 0);
    }
  }
}
