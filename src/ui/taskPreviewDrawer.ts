import { Component, MarkdownRenderer, TFile, type App } from "obsidian";
import { isTaskDueToday, isTaskOverdue } from "../core/ganttMath";
import { stripFrontmatter } from "../core/taskParser";
import type { TaskItem } from "../core/types";
import { getStatusKind } from "../renderers/tableRenderer";

function isSafeExternalUrl(rawUrl: string | null): rawUrl is string {
  if (!rawUrl) return false;
  return /^https?:\/\//i.test(rawUrl.trim());
}

const DEFAULT_DRAWER_WIDTH = 460;
const MIN_DRAWER_WIDTH = 280;
const FALLBACK_MAX_DRAWER_WIDTH = 1200;

export interface TaskPreviewDrawerOptions {
  initialWidth: number;
  onWidthChange: (width: number) => void;
  onStateChange?: (taskId: string | null) => void;
}

export class TaskPreviewDrawer {
  private readonly app: App;
  private readonly onWidthChange: (width: number) => void;
  private readonly onStateChange?: (taskId: string | null) => void;
  private readonly layerEl: HTMLDivElement;
  private readonly drawerEl: HTMLDivElement;
  private readonly headerEl: HTMLDivElement;
  private readonly actionsEl: HTMLDivElement;
  private readonly metaEl: HTMLDivElement;
  private readonly bodyEl: HTMLDivElement;

  private currentTask: TaskItem | null = null;
  private currentWidth: number;
  private renderComponent: Component | null = null;
  private loadSeq = 0;
  private cleanupResize: (() => void) | null = null;

  constructor(app: App, mountParent: HTMLElement, options: TaskPreviewDrawerOptions) {
    this.app = app;
    this.onWidthChange = options.onWidthChange;
    this.onStateChange = options.onStateChange;
    this.currentWidth =
      Number.isFinite(options.initialWidth) && options.initialWidth > 0
        ? options.initialWidth
        : DEFAULT_DRAWER_WIDTH;

    this.layerEl = mountParent.createDiv({ cls: "tb-preview-layer tb-hidden" });

    this.drawerEl = this.layerEl.createDiv({
      cls: "tb-preview-drawer",
      attr: { role: "dialog", "aria-label": "タスククイックプレビュー" },
    });

    const resizeHandle = this.drawerEl.createDiv({
      cls: "tb-preview-resize-handle",
      attr: {
        role: "separator",
        "aria-orientation": "vertical",
        "aria-label": "プレビュー幅を変更",
        title: "ドラッグで幅を変更（ダブルクリックでリセット）",
      },
    });
    this.attachResizeHandlers(resizeHandle);

    this.headerEl = this.drawerEl.createDiv({ cls: "tb-preview-header" });
    this.actionsEl = this.drawerEl.createDiv({ cls: "tb-preview-actions" });
    this.metaEl = this.drawerEl.createDiv({ cls: "tb-preview-meta" });
    this.bodyEl = this.drawerEl.createDiv({ cls: "tb-preview-body markdown-rendered" });

    this.bodyEl.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const linkEl = target.closest("a.internal-link");
      if (!(linkEl instanceof HTMLAnchorElement) || !this.currentTask) return;

      event.preventDefault();
      const href = linkEl.dataset.href ?? linkEl.getAttribute("href") ?? "";
      if (href) {
        void this.app.workspace.openLinkText(href, this.currentTask.filePath, false);
      }
    });
  }

  isOpen(): boolean {
    return this.currentTask !== null && !this.layerEl.hasClass("tb-hidden");
  }

  getCurrentTaskId(): string | null {
    return this.currentTask?.id ?? null;
  }

  open(task: TaskItem, todayISO: string, doneStatuses: string[]): void {
    this.currentTask = task;
    this.layerEl.removeClass("tb-hidden");
    this.applyWidth(this.currentWidth);
    this.onStateChange?.(task.id);

    this.renderHeader(task);
    this.renderActions(task);
    this.renderMeta(task, todayISO, doneStatuses);
    void this.renderBody(task);
  }

  close(): void {
    this.stopResize();
    this.loadSeq += 1;
    this.currentTask = null;
    this.disposeRenderComponent();
    this.layerEl.addClass("tb-hidden");
    this.onStateChange?.(null);
  }

  private clampWidth(widthPx: number): number {
    const containerWidth = this.layerEl.clientWidth;
    const maxWidth =
      containerWidth > 0
        ? Math.max(MIN_DRAWER_WIDTH, Math.floor(containerWidth * 0.92))
        : FALLBACK_MAX_DRAWER_WIDTH;
    return Math.round(Math.min(maxWidth, Math.max(MIN_DRAWER_WIDTH, widthPx)));
  }

  private applyWidth(widthPx: number): number {
    const clamped = this.clampWidth(widthPx);
    this.drawerEl.style.width = `${clamped}px`;
    return clamped;
  }

  private stopResize(): void {
    if (this.cleanupResize) {
      this.cleanupResize();
      this.cleanupResize = null;
    }
  }

  private attachResizeHandlers(handle: HTMLElement): void {
    handle.addEventListener("pointerdown", (event: PointerEvent) => {
      if (event.button !== 0) return;
      event.preventDefault();
      this.stopResize();

      const startX = event.clientX;
      const startWidth = this.drawerEl.getBoundingClientRect().width;
      let latestWidth = this.clampWidth(startWidth);

      this.layerEl.addClass("is-resizing");

      const onMove = (moveEvent: PointerEvent): void => {
        latestWidth = this.applyWidth(startWidth + (startX - moveEvent.clientX));
      };

      const finish = (): void => {
        this.stopResize();
        this.currentWidth = latestWidth;
        this.onWidthChange(latestWidth);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);

      this.cleanupResize = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        this.layerEl.removeClass("is-resizing");
      };
    });

    handle.addEventListener("dblclick", (event: MouseEvent) => {
      event.preventDefault();
      const resetWidth = this.applyWidth(DEFAULT_DRAWER_WIDTH);
      this.currentWidth = resetWidth;
      this.onWidthChange(resetWidth);
    });
  }

  private disposeRenderComponent(): void {
    if (this.renderComponent) {
      this.renderComponent.unload();
      this.renderComponent = null;
    }
  }

  private renderHeader(task: TaskItem): void {
    this.headerEl.empty();

    const topRow = this.headerEl.createDiv({ cls: "tb-preview-header-top" });
    const badges = topRow.createDiv({ cls: "tb-preview-badges" });
    badges.createSpan({
      text: task.source === "backlog" ? "Backlog" : "手動",
      cls: task.source === "backlog" ? "tb-badge tb-badge-backlog" : "tb-badge tb-badge-manual",
    });
    if (task.issueKey) {
      badges.createSpan({ text: task.issueKey, cls: "tb-issue-key" });
    }
    badges.createSpan({ text: task.projectName, cls: "tb-preview-project" });

    const closeBtn = topRow.createEl("button", {
      type: "button",
      text: "×",
      cls: "tb-btn tb-btn-icon tb-preview-close",
      attr: { title: "閉じる (Esc)", "aria-label": "閉じる" },
    });
    closeBtn.addEventListener("click", () => this.close());

    this.headerEl.createEl("h2", {
      text: task.title,
      cls: "tb-preview-title",
    });
  }

  private renderActions(task: TaskItem): void {
    this.actionsEl.empty();

    const openBtn = this.actionsEl.createEl("button", {
      type: "button",
      text: "📄 ノートを開く",
      cls: "tb-btn tb-btn-primary",
    });
    openBtn.addEventListener("click", () => {
      void this.app.workspace.openLinkText(task.filePath, "", false);
    });

    const openNewTabBtn = this.actionsEl.createEl("button", {
      type: "button",
      text: "↗ 新タブで開く",
      cls: "tb-btn",
    });
    openNewTabBtn.addEventListener("click", () => {
      void this.app.workspace.openLinkText(task.filePath, "", true);
    });

    if (isSafeExternalUrl(task.url)) {
      this.actionsEl.createEl("a", {
        text: "🔗 Backlog で開く",
        cls: "tb-btn tb-preview-external",
        attr: {
          href: task.url,
          target: "_blank",
          rel: "noopener noreferrer",
        },
      });
    }
  }

  private renderMeta(task: TaskItem, todayISO: string, doneStatuses: string[]): void {
    this.metaEl.empty();

    const overdue = isTaskOverdue(task, todayISO, doneStatuses);
    const dueToday = isTaskDueToday(task, todayISO, doneStatuses);

    const addItem = (label: string, renderValue: (el: HTMLElement) => void): void => {
      const row = this.metaEl.createDiv({ cls: "tb-preview-meta-row" });
      row.createSpan({ text: label, cls: "tb-preview-meta-label" });
      const valueEl = row.createDiv({ cls: "tb-preview-meta-value" });
      renderValue(valueEl);
    };

    addItem("ステータス", (el) => {
      const kind = getStatusKind(task.status);
      el.createSpan({ text: task.status, cls: `tb-status-pill tb-status-${kind}` });
    });

    addItem("優先度", (el) => {
      if (!task.priority) {
        el.createSpan({ text: "—", cls: "tb-muted" });
        return;
      }
      el.createSpan({ text: task.priority });
    });

    addItem("担当者", (el) => {
      if (!task.assignee) {
        el.createSpan({ text: "—", cls: "tb-muted" });
        return;
      }
      el.createSpan({ text: task.assignee });
    });

    addItem("期間", (el) => {
      if (!task.startDate && !task.dueDate) {
        el.createSpan({ text: "日程未設定", cls: "tb-muted" });
        return;
      }
      const rangeText = `${task.startDate ?? "—"} 〜 ${task.dueDate ?? "—"}`;
      const cls = overdue ? "tb-text-overdue" : dueToday ? "tb-text-due-today" : "";
      el.createSpan({ text: rangeText, cls });
      if (overdue) {
        el.createSpan({ text: "期限切れ", cls: "tb-badge-overdue" });
      } else if (dueToday) {
        el.createSpan({ text: "本日期限", cls: "tb-badge-due-today" });
      }
    });

    if (task.categories.length > 0) {
      addItem("カテゴリ", (el) => {
        const list = el.createDiv({ cls: "tb-tag-list" });
        for (const category of task.categories) {
          list.createSpan({ text: category, cls: "tb-tag-chip" });
        }
      });
    }

    if (task.milestones.length > 0) {
      addItem("マイルストーン", (el) => {
        const list = el.createDiv({ cls: "tb-tag-list" });
        for (const milestone of task.milestones) {
          list.createSpan({ text: milestone, cls: "tb-tag-chip tb-tag-milestone" });
        }
      });
    }
  }

  private async renderBody(task: TaskItem): Promise<void> {
    const seq = ++this.loadSeq;
    this.disposeRenderComponent();
    this.bodyEl.empty();
    this.bodyEl.createDiv({ text: "読み込み中...", cls: "tb-preview-loading" });

    const abstractFile = this.app.vault.getAbstractFileByPath(task.filePath);
    if (!(abstractFile instanceof TFile)) {
      if (seq !== this.loadSeq) return;
      this.bodyEl.empty();
      this.bodyEl.createDiv({ text: "ノートファイルが見つかりませんでした。", cls: "tb-muted" });
      return;
    }

    try {
      const rawMarkdown = await this.app.vault.cachedRead(abstractFile);
      if (seq !== this.loadSeq) return;

      const body = stripFrontmatter(rawMarkdown).trim();
      this.bodyEl.empty();

      if (body.length === 0) {
        this.bodyEl.createDiv({ text: "（本文がありません）", cls: "tb-muted" });
        return;
      }

      const comp = new Component();
      comp.load();
      this.renderComponent = comp;

      await MarkdownRenderer.render(this.app, body, this.bodyEl, task.filePath, comp);
      if (seq !== this.loadSeq) {
        comp.unload();
        if (this.renderComponent === comp) {
          this.renderComponent = null;
        }
      }
    } catch (error) {
      if (seq !== this.loadSeq) return;
      console.error("Task Board: failed to render preview", error);
      this.bodyEl.empty();
      this.bodyEl.createDiv({ text: "プレビューの読み込みに失敗しました。", cls: "tb-text-overdue" });
    }
  }
}
