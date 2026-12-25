import { Notice, Plugin, type WorkspaceLeaf } from "obsidian";
import type { CreateManualTaskInput, TaskBoardSettings } from "./core/types";
import {
  createManualTaskNote,
  listVaultFolders,
  loadTasksFromVault,
} from "./services/taskVaultService";
import { extractFilterOptions } from "./core/taskFilters";
import { DEFAULT_SETTINGS, TaskBoardSettingTab } from "./settings";
import { CreateTaskModal } from "./ui/createTaskModal";
import { TaskBoardView, VIEW_TYPE_TASK_BOARD } from "./views/taskBoardView";

const REFRESH_DEBOUNCE_MS = 500;

export default class TaskBoardPlugin extends Plugin {
  settings: TaskBoardSettings = { ...DEFAULT_SETTINGS };
  private refreshTimer: number | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.registerView(VIEW_TYPE_TASK_BOARD, (leaf: WorkspaceLeaf) => {
      return new TaskBoardView(leaf, this);
    });

    this.registerHoverLinkSource(VIEW_TYPE_TASK_BOARD, {
      display: "Task Board",
      defaultMod: true,
    });

    this.addRibbonIcon("layout-dashboard", "Task Board を開く", () => {
      void this.activateView();
    });

    this.addCommand({
      id: "open-task-board",
      name: "Task Board を開く",
      callback: () => {
        void this.activateView();
      },
    });

    this.addCommand({
      id: "create-manual-task",
      name: "手動タスクを作成",
      callback: () => {
        const tasks = loadTasksFromVault(this.app, this.settings);
        const options = extractFilterOptions(tasks);
        this.openCreateTaskModal({
          existingProjects: options.projects,
          existingAssignees: options.assignees,
          existingCategories: options.categories,
          existingMilestones: options.milestones,
        });
      },
    });

    this.addSettingTab(new TaskBoardSettingTab(this.app, this));

    // Vault / MetadataCache 変更を 500ms デバウンスで監視し自動更新
    this.registerEvent(
      this.app.metadataCache.on("changed", () => this.scheduleRefresh())
    );
    this.registerEvent(
      this.app.vault.on("create", () => this.scheduleRefresh())
    );
    this.registerEvent(
      this.app.vault.on("delete", () => this.scheduleRefresh())
    );
    this.registerEvent(
      this.app.vault.on("rename", () => this.scheduleRefresh())
    );
  }

  onunload(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<TaskBoardSettings> | null;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(loaded ?? {}),
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  async activateView(): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE_TASK_BOARD)[0];

    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({
        type: VIEW_TYPE_TASK_BOARD,
        active: true,
      });
    }

    workspace.revealLeaf(leaf);
  }

  openCreateTaskModal(options: {
    existingProjects: string[];
    existingAssignees: string[];
    existingCategories: string[];
    existingMilestones: string[];
  }): void {
    const modal = new CreateTaskModal(this.app, {
      ...options,
      defaultFolder: this.settings.manualTaskFolder,
      existingFolders: listVaultFolders(this.app),
      onSubmit: async (input: CreateManualTaskInput) => {
        const file = await createManualTaskNote(this.app, this.settings, input);
        new Notice(`タスクノートを作成しました: ${file.name}`);
        this.refreshOpenViews();
        if (input.openAfterCreate) {
          await this.app.workspace.openLinkText(file.path, "", false);
        }
      },
    });
    modal.open();
  }

  refreshOpenViews(): void {
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_TASK_BOARD);
    for (const leaf of leaves) {
      if (leaf.view instanceof TaskBoardView) {
        leaf.view.refreshData();
      }
    }
  }

  savePreviewDrawerWidth(width: number): void {
    this.settings.previewDrawerWidth = Math.round(width);
    void this.saveSettings();
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      this.refreshOpenViews();
    }, REFRESH_DEBOUNCE_MS);
  }
}
