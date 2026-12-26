import { Modal, Notice, type App } from "obsidian";
import { parseCommaList } from "../core/taskParser";
import type { CreateManualTaskInput } from "../core/types";
import { FolderSuggest } from "./folderSuggest";

export interface CreateTaskModalOptions {
  defaultFolder: string;
  existingFolders: string[];
  existingProjects: string[];
  existingAssignees: string[];
  existingCategories: string[];
  existingMilestones: string[];
  onSubmit: (input: CreateManualTaskInput) => Promise<void>;
}

export class CreateTaskModal extends Modal {
  private readonly options: CreateTaskModalOptions;
  private folderSuggest: FolderSuggest | null = null;

  constructor(app: App, options: CreateTaskModalOptions) {
    super(app);
    this.options = options;
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("tb-modal");

    contentEl.createEl("h2", { text: "手動タスクを作成", cls: "tb-modal-title" });

    const form = contentEl.createEl("form", { cls: "tb-modal-form" });

    const createField = (labelText: string, required = false): HTMLDivElement => {
      const field = form.createDiv({ cls: "tb-field" });
      const label = field.createEl("label", { cls: "tb-field-label" });
      label.appendText(labelText);
      if (required) {
        label.createSpan({ text: " *", cls: "tb-required" });
      }
      return field;
    };

    // タイトル（必須）
    const titleField = createField("タイトル", true);
    const titleInput = titleField.createEl("input", {
      type: "text",
      cls: "tb-input",
      attr: { placeholder: "例: 設計レビュー資料の作成", required: "true" },
    });

    // 保存先フォルダ（サジェスト付き入力＋新規パス自由入力）
    const folderField = createField("保存先フォルダ");
    const folderPicker = folderField.createDiv({ cls: "tb-folder-picker" });
    const defaultFolder = this.options.defaultFolder.trim().replace(/^\/+|\/+$/g, "");

    const folderInput = folderPicker.createEl("input", {
      type: "text",
      cls: "tb-input tb-folder-input",
      value: defaultFolder,
      attr: {
        placeholder: "入力して候補を絞り込み（空欄で Vault ルート）",
        autocomplete: "off",
      },
    });
    this.folderSuggest = new FolderSuggest(
      this.app,
      folderInput,
      this.options.existingFolders,
      defaultFolder
    );

    const clearFolderBtn = folderPicker.createEl("button", {
      type: "button",
      text: "×",
      cls: "tb-btn tb-btn-icon tb-folder-clear-btn",
      attr: {
        title: "クリアして全フォルダ候補を表示",
        "aria-label": "保存先フォルダをクリア",
      },
    });
    clearFolderBtn.addEventListener("click", () => {
      folderInput.value = "";
      folderInput.focus();
      folderInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    // プロジェクト名（既存候補＋自由入力）
    const projectRow = form.createDiv({ cls: "tb-field-row" });
    const projectField = projectRow.createDiv({ cls: "tb-field" });
    projectField.createEl("label", { text: "プロジェクト名", cls: "tb-field-label" });
    const projectListId = "tb-project-options";
    const projectInput = projectField.createEl("input", {
      type: "text",
      cls: "tb-input",
      attr: { list: projectListId, placeholder: "例: 社内改善" },
    });
    const projectDatalist = projectField.createEl("datalist", {
      attr: { id: projectListId },
    });
    for (const proj of this.options.existingProjects) {
      projectDatalist.createEl("option", { attr: { value: proj } });
    }

    // プロジェクトキー（任意）
    const projectKeyField = projectRow.createDiv({ cls: "tb-field" });
    projectKeyField.createEl("label", { text: "プロジェクトキー（任意）", cls: "tb-field-label" });
    const projectKeyInput = projectKeyField.createEl("input", {
      type: "text",
      cls: "tb-input",
      attr: { placeholder: "例: INTERNAL" },
    });

    // ステータス / 優先度
    const metaRow = form.createDiv({ cls: "tb-field-row" });
    const statusField = metaRow.createDiv({ cls: "tb-field" });
    statusField.createEl("label", { text: "ステータス", cls: "tb-field-label" });
    const statusSelect = statusField.createEl("select", { cls: "tb-select" });
    for (const status of ["未対応", "処理中", "処理済み", "完了"]) {
      statusSelect.createEl("option", { text: status, attr: { value: status } });
    }

    const priorityField = metaRow.createDiv({ cls: "tb-field" });
    priorityField.createEl("label", { text: "優先度", cls: "tb-field-label" });
    const prioritySelect = priorityField.createEl("select", { cls: "tb-select" });
    for (const prio of ["高", "中", "低", ""]) {
      prioritySelect.createEl("option", {
        text: prio || "未設定",
        attr: { value: prio },
      });
    }
    prioritySelect.value = "中";

    // 担当者 / 種別
    const ownerRow = form.createDiv({ cls: "tb-field-row" });
    const assigneeField = ownerRow.createDiv({ cls: "tb-field" });
    assigneeField.createEl("label", { text: "担当者", cls: "tb-field-label" });
    const assigneeListId = "tb-assignee-options";
    const assigneeInput = assigneeField.createEl("input", {
      type: "text",
      cls: "tb-input",
      attr: { list: assigneeListId, placeholder: "例: 岩本" },
    });
    const assigneeDatalist = assigneeField.createEl("datalist", {
      attr: { id: assigneeListId },
    });
    for (const assignee of this.options.existingAssignees) {
      assigneeDatalist.createEl("option", { attr: { value: assignee } });
    }

    const issueTypeField = ownerRow.createDiv({ cls: "tb-field" });
    issueTypeField.createEl("label", { text: "種別", cls: "tb-field-label" });
    const issueTypeInput = issueTypeField.createEl("input", {
      type: "text",
      cls: "tb-input",
      value: "タスク",
      attr: { placeholder: "例: タスク / メモ" },
    });

    // カテゴリ / マイルストーン
    const tagRow = form.createDiv({ cls: "tb-field-row" });
    const categoryField = tagRow.createDiv({ cls: "tb-field" });
    categoryField.createEl("label", {
      text: "カテゴリ（カンマ区切り・任意）",
      cls: "tb-field-label",
    });
    const categoryListId = "tb-category-options";
    const categoryInput = categoryField.createEl("input", {
      type: "text",
      cls: "tb-input",
      attr: { list: categoryListId, placeholder: "例: API, フロントエンド" },
    });
    const categoryDatalist = categoryField.createEl("datalist", {
      attr: { id: categoryListId },
    });
    for (const category of this.options.existingCategories) {
      categoryDatalist.createEl("option", { attr: { value: category } });
    }

    const milestoneField = tagRow.createDiv({ cls: "tb-field" });
    milestoneField.createEl("label", {
      text: "マイルストーン（カンマ区切り・任意）",
      cls: "tb-field-label",
    });
    const milestoneListId = "tb-milestone-options";
    const milestoneInput = milestoneField.createEl("input", {
      type: "text",
      cls: "tb-input",
      attr: { list: milestoneListId, placeholder: "例: v1.0, リリース判定" },
    });
    const milestoneDatalist = milestoneField.createEl("datalist", {
      attr: { id: milestoneListId },
    });
    for (const milestone of this.options.existingMilestones) {
      milestoneDatalist.createEl("option", { attr: { value: milestone } });
    }

    // 開始日 / 期限日
    const dateRow = form.createDiv({ cls: "tb-field-row" });
    const startField = dateRow.createDiv({ cls: "tb-field" });
    startField.createEl("label", { text: "開始日（任意）", cls: "tb-field-label" });
    const startInput = startField.createEl("input", {
      type: "date",
      cls: "tb-input",
    });

    const dueField = dateRow.createDiv({ cls: "tb-field" });
    dueField.createEl("label", { text: "期限日（任意）", cls: "tb-field-label" });
    const dueInput = dueField.createEl("input", {
      type: "date",
      cls: "tb-input",
    });

    // 作成後にノートを開く
    const openLabel = form.createEl("label", { cls: "tb-checkbox-label" });
    const openCheckbox = openLabel.createEl("input", { type: "checkbox" });
    openLabel.createSpan({ text: "作成後にノートを開く" });

    // アクションボタン
    const actions = form.createDiv({ cls: "tb-modal-actions" });
    const cancelBtn = actions.createEl("button", {
      type: "button",
      text: "キャンセル",
      cls: "tb-btn",
    });
    cancelBtn.addEventListener("click", () => this.close());

    const submitBtn = actions.createEl("button", {
      type: "submit",
      text: "作成する",
      cls: "tb-btn tb-btn-primary",
      attr: { title: "Cmd+Enter / Ctrl+Enter でも作成できます" },
    });

    form.addEventListener("keydown", (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        form.requestSubmit();
      }
    });

    let submitting = false;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submitting) return;

      const title = titleInput.value.trim();
      if (!title) {
        new Notice("タイトルを入力してください。");
        titleInput.focus();
        return;
      }

      submitting = true;
      submitBtn.disabled = true;

      try {
        await this.options.onSubmit({
          folder: folderInput.value.trim(),
          title,
          projectName: projectInput.value.trim() || "未分類",
          projectKey: projectKeyInput.value.trim(),
          status: statusSelect.value || "未対応",
          priority: prioritySelect.value,
          assignee: assigneeInput.value.trim(),
          issueType: issueTypeInput.value.trim() || "タスク",
          categories: Array.from(new Set(parseCommaList(categoryInput.value))),
          milestones: Array.from(new Set(parseCommaList(milestoneInput.value))),
          startDate: startInput.value,
          dueDate: dueInput.value,
          openAfterCreate: openCheckbox.checked,
        });
        this.close();
      } catch (error) {
        console.error("Task Board: failed to create manual task", error);
        new Notice("手動タスクノートの作成に失敗しました。");
        submitting = false;
        submitBtn.disabled = false;
      }
    });

    window.setTimeout(() => titleInput.focus(), 10);
  }

  onClose(): void {
    this.folderSuggest?.close();
    this.folderSuggest = null;
    this.contentEl.empty();
  }
}
