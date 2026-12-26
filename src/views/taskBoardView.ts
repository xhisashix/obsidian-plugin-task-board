import { ItemView, Notice, type WorkspaceLeaf } from "obsidian";
import { getTodayISO, isTaskOverdue } from "../core/ganttMath";
import { extractFilterOptions, filterTasks } from "../core/taskFilters";
import { parseCommaList } from "../core/taskParser";
import type {
  GanttRangeDays,
  SortKey,
  TaskBoardSettings,
  TaskFilterState,
  TaskItem,
  TaskSource,
} from "../core/types";
import { renderGanttView } from "../renderers/ganttRenderer";
import { renderTableView } from "../renderers/tableRenderer";
import { loadTasksFromVault, loadTasksFromVaultFresh } from "../services/taskVaultService";
import { TaskPreviewDrawer } from "../ui/taskPreviewDrawer";

function formatTimeHMS(now: Date = new Date()): string {
  const h = String(now.getHours()).padStart(2, "0");
  const m = String(now.getMinutes()).padStart(2, "0");
  const s = String(now.getSeconds()).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export const VIEW_TYPE_TASK_BOARD = "task-board-view";

export interface TaskBoardViewHost {
  settings: TaskBoardSettings;
  openCreateTaskModal(options: {
    existingProjects: string[];
    existingAssignees: string[];
    existingCategories: string[];
    existingMilestones: string[];
  }): void;
  savePreviewDrawerWidth(width: number): void;
}

export class TaskBoardView extends ItemView {
  private readonly host: TaskBoardViewHost;
  private allTasks: TaskItem[] = [];
  private state: TaskFilterState;

  // 静的シェル要素参照（検索 input のフォーカス維持のため再生成しない）
  private tabTableBtn!: HTMLButtonElement;
  private tabGanttBtn!: HTMLButtonElement;
  private refreshBtn!: HTMLButtonElement;
  private isRefreshing = false;
  private lastUpdatedText = "";
  private projectSelect!: HTMLSelectElement;
  private statusSelect!: HTMLSelectElement;
  private assigneeSelect!: HTMLSelectElement;
  private categorySelect!: HTMLSelectElement;
  private milestoneSelect!: HTMLSelectElement;
  private sourceSelect!: HTMLSelectElement;
  private queryInput!: HTMLInputElement;
  private hideDoneCheckbox!: HTMLInputElement;
  private hideUndatedLabel!: HTMLLabelElement;
  private hideUndatedCheckbox!: HTMLInputElement;
  private groupToggleLabel!: HTMLLabelElement;
  private groupToggleCheckbox!: HTMLInputElement;
  private summaryEl!: HTMLDivElement;
  private ganttControlsEl!: HTMLDivElement;
  private tableControlsEl!: HTMLDivElement;
  private rangeButtons: Map<GanttRangeDays, HTMLButtonElement> = new Map();
  private mainContainerEl!: HTMLDivElement;
  private subtitleEl!: HTMLParagraphElement;
  private legendHintEl!: HTMLSpanElement;
  private previewDrawer!: TaskPreviewDrawer;

  private lastGanttScrollEl: HTMLElement | null = null;
  private lastTodayLeftPx: number | null = null;

  constructor(leaf: WorkspaceLeaf, host: TaskBoardViewHost) {
    super(leaf);
    this.host = host;
    this.state = {
      view: host.settings.defaultView,
      project: "all",
      status: "all",
      assignee: "all",
      category: "all",
      milestone: "all",
      source: "all",
      query: "",
      hideDone: true,
      hideUndated: false,
      groupByProject: true,
      sortKey: "dueDate",
      sortAsc: true,
      ganttRange: host.settings.defaultGanttRange,
      ganttOffsetDays: 0,
      collapsedProjects: {},
    };
  }

  getViewType(): string {
    return VIEW_TYPE_TASK_BOARD;
  }

  getDisplayText(): string {
    return "Task Board";
  }

  getIcon(): string {
    return "layout-dashboard";
  }

  async onOpen(): Promise<void> {
    this.buildShell();
    this.registerDomEvent(window, "keydown", (event: KeyboardEvent) => {
      if (event.key === "Escape" && this.previewDrawer.isOpen()) {
        event.preventDefault();
        this.previewDrawer.close();
      }
    });
    this.refreshData();
  }

  async onClose(): Promise<void> {
    this.previewDrawer?.close();
    this.lastGanttScrollEl = null;
    this.contentEl.empty();
  }

  refreshData(): void {
    this.allTasks = loadTasksFromVault(this.app, this.host.settings);
    this.lastUpdatedText = formatTimeHMS();
    this.applyRefreshedTasks();
  }

  async forceRefresh(): Promise<void> {
    if (this.isRefreshing) return;
    this.isRefreshing = true;
    if (this.refreshBtn) {
      this.refreshBtn.disabled = true;
      this.refreshBtn.setText("🔄 更新中...");
    }

    try {
      this.allTasks = await loadTasksFromVaultFresh(this.app, this.host.settings);
      this.lastUpdatedText = formatTimeHMS();
      this.applyRefreshedTasks();
      new Notice(`Task Board を更新しました（${this.allTasks.length}件）`);
    } catch (error) {
      console.error("Task Board: failed to refresh tasks", error);
      new Notice("Task Board の更新に失敗しました。");
    } finally {
      this.isRefreshing = false;
      if (this.refreshBtn) {
        this.refreshBtn.disabled = false;
        this.refreshBtn.setText("🔄 更新");
      }
    }
  }

  private applyRefreshedTasks(): void {
    this.updateFilterDropdowns();
    this.renderBody();

    const currentPreviewId = this.previewDrawer?.getCurrentTaskId();
    if (currentPreviewId) {
      const updated = this.allTasks.find((t) => t.id === currentPreviewId);
      if (updated) {
        const doneStatuses = parseCommaList(this.host.settings.doneStatuses);
        this.previewDrawer.open(updated, getTodayISO(), doneStatuses);
      } else {
        this.previewDrawer.close();
      }
    }
  }

  getFilterOptions(): {
    projects: string[];
    assignees: string[];
    categories: string[];
    milestones: string[];
  } {
    const opts = extractFilterOptions(this.allTasks);
    return {
      projects: opts.projects,
      assignees: opts.assignees,
      categories: opts.categories,
      milestones: opts.milestones,
    };
  }

  private buildShell(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass("tb-root");

    const scrollArea = root.createDiv({ cls: "tb-scroll-area" });
    const inner = scrollArea.createDiv({ cls: "tb-container" });

    // ヘッダー
    const header = inner.createDiv({ cls: "tb-header" });
    const brand = header.createDiv({ cls: "tb-brand" });
    brand.createDiv({ text: "TB", cls: "tb-logo" });
    const titleWrap = brand.createDiv({ cls: "tb-title-wrap" });
    titleWrap.createEl("h1", { text: "Task Board", cls: "tb-title" });
    this.subtitleEl = titleWrap.createEl("p", {
      text: `基準日: ${getTodayISO()}`,
      cls: "tb-subtitle",
    });

    const headerActions = header.createDiv({ cls: "tb-header-actions" });
    const tabGroup = headerActions.createDiv({ cls: "tb-tab-group" });

    this.tabTableBtn = tabGroup.createEl("button", {
      type: "button",
      text: "📋 テーブル",
      cls: "tb-tab-btn",
    });
    this.tabTableBtn.addEventListener("click", () => {
      if (this.state.view !== "table") {
        this.state.view = "table";
        this.renderBody();
      }
    });

    this.tabGanttBtn = tabGroup.createEl("button", {
      type: "button",
      text: "📊 ガントチャート",
      cls: "tb-tab-btn",
    });
    this.tabGanttBtn.addEventListener("click", () => {
      if (this.state.view !== "gantt") {
        this.state.view = "gantt";
        this.renderBody();
        this.scrollToToday(false);
      }
    });

    const createBtn = headerActions.createEl("button", {
      type: "button",
      text: "＋ タスク作成",
      cls: "tb-btn tb-btn-primary",
    });
    createBtn.addEventListener("click", () => {
      const opts = this.getFilterOptions();
      this.host.openCreateTaskModal({
        existingProjects: opts.projects,
        existingAssignees: opts.assignees,
        existingCategories: opts.categories,
        existingMilestones: opts.milestones,
      });
    });

    this.refreshBtn = headerActions.createEl("button", {
      type: "button",
      text: "🔄 更新",
      cls: "tb-btn",
    });
    this.refreshBtn.addEventListener("click", () => {
      void this.forceRefresh();
    });

    // フィルタバー
    const filterCard = inner.createDiv({ cls: "tb-filter-card" });
    const filterRow = filterCard.createDiv({ cls: "tb-filter-row" });

    // プロジェクト
    const projectWrap = filterRow.createEl("label", { cls: "tb-filter-item" });
    projectWrap.createSpan({ text: "プロジェクト" });
    this.projectSelect = projectWrap.createEl("select", { cls: "tb-select tb-select-compact" });
    this.projectSelect.addEventListener("change", () => {
      this.state.project = this.projectSelect.value;
      this.renderBody();
    });

    // ステータス
    const statusWrap = filterRow.createEl("label", { cls: "tb-filter-item" });
    statusWrap.createSpan({ text: "ステータス" });
    this.statusSelect = statusWrap.createEl("select", { cls: "tb-select tb-select-compact" });
    this.statusSelect.addEventListener("change", () => {
      this.state.status = this.statusSelect.value;
      this.renderBody();
    });

    // 担当者
    const assigneeWrap = filterRow.createEl("label", { cls: "tb-filter-item" });
    assigneeWrap.createSpan({ text: "担当者" });
    this.assigneeSelect = assigneeWrap.createEl("select", { cls: "tb-select tb-select-compact" });
    this.assigneeSelect.addEventListener("change", () => {
      this.state.assignee = this.assigneeSelect.value;
      this.renderBody();
    });

    // カテゴリ
    const categoryWrap = filterRow.createEl("label", { cls: "tb-filter-item" });
    categoryWrap.createSpan({ text: "カテゴリ" });
    this.categorySelect = categoryWrap.createEl("select", { cls: "tb-select tb-select-compact" });
    this.categorySelect.addEventListener("change", () => {
      this.state.category = this.categorySelect.value;
      this.renderBody();
    });

    // マイルストーン
    const milestoneWrap = filterRow.createEl("label", { cls: "tb-filter-item" });
    milestoneWrap.createSpan({ text: "マイルストーン" });
    this.milestoneSelect = milestoneWrap.createEl("select", { cls: "tb-select tb-select-compact" });
    this.milestoneSelect.addEventListener("change", () => {
      this.state.milestone = this.milestoneSelect.value;
      this.renderBody();
    });

    // 種別
    const sourceWrap = filterRow.createEl("label", { cls: "tb-filter-item" });
    sourceWrap.createSpan({ text: "種別" });
    this.sourceSelect = sourceWrap.createEl("select", { cls: "tb-select tb-select-compact" });
    this.sourceSelect.createEl("option", { text: "すべて", attr: { value: "all" } });
    this.sourceSelect.createEl("option", { text: "Backlog", attr: { value: "backlog" } });
    this.sourceSelect.createEl("option", { text: "手動タスク", attr: { value: "manual" } });
    this.sourceSelect.addEventListener("change", () => {
      this.state.source = this.sourceSelect.value as "all" | TaskSource;
      this.renderBody();
    });

    // キーワード検索
    this.queryInput = filterRow.createEl("input", {
      type: "search",
      cls: "tb-input tb-search-input",
      attr: { placeholder: "🔍 キー・タイトル・担当者・カテゴリ検索..." },
    });
    this.queryInput.addEventListener("input", () => {
      this.state.query = this.queryInput.value;
      this.renderBody();
    });

    // トグル群
    const toggleWrap = filterRow.createDiv({ cls: "tb-filter-toggles" });

    const hideDoneLabel = toggleWrap.createEl("label", { cls: "tb-checkbox-label" });
    this.hideDoneCheckbox = hideDoneLabel.createEl("input", { type: "checkbox" });
    this.hideDoneCheckbox.checked = this.state.hideDone;
    hideDoneLabel.createSpan({ text: "完了を隠す" });
    this.hideDoneCheckbox.addEventListener("change", () => {
      this.state.hideDone = this.hideDoneCheckbox.checked;
      this.renderBody();
    });

    this.hideUndatedLabel = toggleWrap.createEl("label", { cls: "tb-checkbox-label" });
    this.hideUndatedCheckbox = this.hideUndatedLabel.createEl("input", { type: "checkbox" });
    this.hideUndatedCheckbox.checked = this.state.hideUndated;
    this.hideUndatedLabel.createSpan({ text: "日程未設定を隠す" });
    this.hideUndatedCheckbox.addEventListener("change", () => {
      this.state.hideUndated = this.hideUndatedCheckbox.checked;
      this.renderBody();
    });

    // サマリー行＆ビュー別コントロール
    const summaryRow = filterCard.createDiv({ cls: "tb-summary-row" });
    this.summaryEl = summaryRow.createDiv({ cls: "tb-summary-stats" });

    this.tableControlsEl = summaryRow.createDiv({ cls: "tb-view-controls" });
    this.groupToggleLabel = this.tableControlsEl.createEl("label", { cls: "tb-checkbox-label" });
    this.groupToggleCheckbox = this.groupToggleLabel.createEl("input", { type: "checkbox" });
    this.groupToggleCheckbox.checked = this.state.groupByProject;
    this.groupToggleLabel.createSpan({ text: "プロジェクト別グループ" });
    this.groupToggleCheckbox.addEventListener("change", () => {
      this.state.groupByProject = this.groupToggleCheckbox.checked;
      this.renderBody();
    });

    this.ganttControlsEl = summaryRow.createDiv({ cls: "tb-view-controls" });
    const rangeGroup = this.ganttControlsEl.createDiv({ cls: "tb-range-group" });
    const rangeDefs: Array<{ days: GanttRangeDays; label: string }> = [
      { days: 14, label: "2週間" },
      { days: 30, label: "1ヶ月" },
      { days: 90, label: "3ヶ月" },
    ];
    for (const def of rangeDefs) {
      const btn = rangeGroup.createEl("button", {
        type: "button",
        text: def.label,
        cls: "tb-range-btn",
      });
      btn.addEventListener("click", () => {
        this.state.ganttRange = def.days;
        this.renderBody();
        this.scrollToToday(false);
      });
      this.rangeButtons.set(def.days, btn);
    }

    const navGroup = this.ganttControlsEl.createDiv({ cls: "tb-nav-group" });
    const prevBtn = navGroup.createEl("button", {
      type: "button",
      text: "◀",
      cls: "tb-btn tb-btn-icon",
      attr: { title: "前の期間へ移動" },
    });
    prevBtn.addEventListener("click", () => {
      this.state.ganttOffsetDays -= Math.max(7, Math.floor(this.state.ganttRange / 2));
      this.renderBody();
    });

    const todayBtn = navGroup.createEl("button", {
      type: "button",
      text: "今日へ移動",
      cls: "tb-btn",
    });
    todayBtn.addEventListener("click", () => {
      this.state.ganttOffsetDays = 0;
      this.renderBody();
      this.scrollToToday(true);
    });

    const nextBtn = navGroup.createEl("button", {
      type: "button",
      text: "▶",
      cls: "tb-btn tb-btn-icon",
      attr: { title: "次の期間へ移動" },
    });
    nextBtn.addEventListener("click", () => {
      this.state.ganttOffsetDays += Math.max(7, Math.floor(this.state.ganttRange / 2));
      this.renderBody();
    });

    // メイン表示領域
    this.mainContainerEl = inner.createDiv({ cls: "tb-main-card" });

    // 凡例
    const footer = inner.createDiv({ cls: "tb-legend-footer" });
    const legendItems = footer.createDiv({ cls: "tb-legend-items" });

    const addDotLegend = (label: string, dotClass: string): void => {
      const item = legendItems.createSpan({ cls: "tb-legend-item" });
      item.createSpan({ cls: `tb-legend-dot ${dotClass}` });
      item.appendText(label);
    };

    addDotLegend("未対応", "tb-dot-todo");
    addDotLegend("処理中", "tb-dot-progress");
    addDotLegend("処理済み", "tb-dot-resolved");
    addDotLegend("期限切れ", "tb-dot-overdue");

    const msItem = legendItems.createSpan({ cls: "tb-legend-item" });
    msItem.createSpan({ text: "◆", cls: "tb-legend-milestone" });
    msItem.appendText("マイルストーン（開始/期限どちらかのみ）");

    this.legendHintEl = footer.createSpan({
      text: "行クリックでクイックプレビュー / 📄 でノートを開く / Cmd(Ctrl)+ホバーでページプレビュー",
      cls: "tb-legend-hint",
    });

    this.previewDrawer = new TaskPreviewDrawer(this.app, root, {
      initialWidth: this.host.settings.previewDrawerWidth,
      onWidthChange: (width: number) => this.host.savePreviewDrawerWidth(width),
      onStateChange: () => this.syncPreviewHighlight(),
    });
  }

  private updateFilterDropdowns(): void {
    const options = extractFilterOptions(this.allTasks);

    const repopulate = (
      selectEl: HTMLSelectElement,
      values: string[],
      currentValue: string
    ): string => {
      selectEl.empty();
      selectEl.createEl("option", { text: "すべて", attr: { value: "all" } });
      for (const value of values) {
        selectEl.createEl("option", { text: value, attr: { value } });
      }
      const nextValue = currentValue !== "all" && values.includes(currentValue) ? currentValue : "all";
      selectEl.value = nextValue;
      return nextValue;
    };

    this.state.project = repopulate(this.projectSelect, options.projects, this.state.project);
    this.state.status = repopulate(this.statusSelect, options.statuses, this.state.status);
    this.state.assignee = repopulate(this.assigneeSelect, options.assignees, this.state.assignee);
    this.state.category = repopulate(this.categorySelect, options.categories, this.state.category);
    this.state.milestone = repopulate(
      this.milestoneSelect,
      options.milestones,
      this.state.milestone
    );
  }

  private renderBody(): void {
    const todayISO = getTodayISO();
    const updatedSuffix = this.lastUpdatedText ? ` / 最終更新: ${this.lastUpdatedText}` : "";
    this.subtitleEl.setText(
      `基準日: ${todayISO}（Backlog・手動タスク統合ビュー${updatedSuffix}）`
    );

    const isTable = this.state.view === "table";
    this.tabTableBtn.toggleClass("is-active", isTable);
    this.tabGanttBtn.toggleClass("is-active", !isTable);

    this.tableControlsEl.toggleClass("tb-hidden", !isTable);
    this.ganttControlsEl.toggleClass("tb-hidden", isTable);
    this.hideUndatedLabel.toggleClass("tb-hidden", isTable);
    this.legendHintEl.setText(
      isTable
        ? "行クリックでクイックプレビュー / 📄 でノートを開く / Cmd(Ctrl)+ホバーでページプレビュー"
        : "行・バー・◆クリックでクイックプレビュー / 📄 でノートを開く / Cmd(Ctrl)+ホバーでページプレビュー"
    );

    for (const [days, btn] of this.rangeButtons.entries()) {
      btn.toggleClass("is-active", days === this.state.ganttRange);
    }

    const doneStatuses = parseCommaList(this.host.settings.doneStatuses);
    const filtered = filterTasks(this.allTasks, this.state, doneStatuses);

    this.renderSummary(filtered, todayISO, doneStatuses);

    if (isTable) {
      this.lastGanttScrollEl = null;
      this.lastTodayLeftPx = null;
      renderTableView(this.mainContainerEl, filtered, this.state, todayISO, doneStatuses, {
        onToggleSort: (sortKey: SortKey) => {
          if (this.state.sortKey === sortKey) {
            this.state.sortAsc = !this.state.sortAsc;
          } else {
            this.state.sortKey = sortKey;
            this.state.sortAsc = true;
          }
          this.renderBody();
        },
        onToggleProjectCollapse: (projectName: string) => {
          this.state.collapsedProjects[projectName] = !this.state.collapsedProjects[projectName];
          this.renderBody();
        },
        onOpenTask: (task: TaskItem) => this.openTaskNote(task),
        onPreviewTask: (task: TaskItem) => this.togglePreview(task, todayISO, doneStatuses),
        onHoverTask: (task: TaskItem, event: MouseEvent, targetEl: HTMLElement) =>
          this.triggerHoverPreview(task, event, targetEl),
      });
    } else {
      const result = renderGanttView(
        this.mainContainerEl,
        filtered,
        this.state,
        todayISO,
        doneStatuses,
        {
          onToggleProjectCollapse: (projectName: string) => {
            this.state.collapsedProjects[projectName] = !this.state.collapsedProjects[projectName];
            this.renderBody();
          },
          onOpenTask: (task: TaskItem) => this.openTaskNote(task),
          onPreviewTask: (task: TaskItem) => this.togglePreview(task, todayISO, doneStatuses),
          onHoverTask: (task: TaskItem, event: MouseEvent, targetEl: HTMLElement) =>
            this.triggerHoverPreview(task, event, targetEl),
        }
      );
      this.lastGanttScrollEl = result.scrollContainer;
      this.lastTodayLeftPx = result.todayLeftPx;
    }

    this.syncPreviewHighlight();
  }

  private syncPreviewHighlight(): void {
    const activeId = this.previewDrawer?.getCurrentTaskId() ?? null;
    const rows = this.mainContainerEl.querySelectorAll<HTMLElement>("[data-task-id]");
    rows.forEach((row) => {
      row.toggleClass("is-previewing", activeId !== null && row.dataset.taskId === activeId);
    });
  }

  private renderSummary(tasks: TaskItem[], todayISO: string, doneStatuses: string[]): void {
    this.summaryEl.empty();

    const total = tasks.length;
    const backlogCount = tasks.filter((t) => t.source === "backlog").length;
    const manualCount = tasks.filter((t) => t.source === "manual").length;
    const overdueCount = tasks.filter((t) => isTaskOverdue(t, todayISO, doneStatuses)).length;

    const countSpan = this.summaryEl.createSpan();
    countSpan.appendText("表示件数: ");
    countSpan.createEl("strong", { text: `${total}件`, cls: "tb-summary-strong" });
    countSpan.appendText(`（Backlog ${backlogCount} / 手動 ${manualCount}）`);

    if (overdueCount > 0) {
      this.summaryEl.createSpan({
        text: `⚠ 期限切れ: ${overdueCount}件`,
        cls: "tb-summary-overdue",
      });
    } else {
      this.summaryEl.createSpan({ text: "期限切れ: 0件" });
    }
  }

  private scrollToToday(smooth: boolean): void {
    const scrollEl = this.lastGanttScrollEl;
    const todayLeft = this.lastTodayLeftPx;
    if (!scrollEl || todayLeft === null) return;

    window.requestAnimationFrame(() => {
      const targetLeft = Math.max(0, todayLeft - scrollEl.clientWidth / 2);
      scrollEl.scrollTo({
        left: targetLeft,
        behavior: smooth ? "smooth" : "auto",
      });
    });
  }

  private togglePreview(task: TaskItem, todayISO: string, doneStatuses: string[]): void {
    if (this.previewDrawer.isOpen() && this.previewDrawer.getCurrentTaskId() === task.id) {
      this.previewDrawer.close();
      return;
    }
    this.previewDrawer.open(task, todayISO, doneStatuses);
  }

  private openTaskNote(task: TaskItem): void {
    void this.app.workspace.openLinkText(task.filePath, "", false);
  }

  private triggerHoverPreview(
    task: TaskItem,
    event: MouseEvent,
    targetEl: HTMLElement
  ): void {
    this.app.workspace.trigger("hover-link", {
      event,
      source: VIEW_TYPE_TASK_BOARD,
      hoverParent: this,
      targetEl,
      linktext: task.filePath,
      sourcePath: "",
    });
  }
}
