import { PluginSettingTab, Setting, type App } from "obsidian";
import type { BoardViewMode, GanttRangeDays, TaskBoardSettings } from "./core/types";

export const DEFAULT_SETTINGS: TaskBoardSettings = {
  targetFolder: "",
  excludePaths: "templates",
  manualTaskFolder: "tasks",
  doneStatuses: "完了, done, Closed",
  defaultView: "table",
  defaultGanttRange: 14,
  previewDrawerWidth: 460,
};

export interface SettingsTabHost {
  settings: TaskBoardSettings;
  saveSettings(): Promise<void>;
  refreshOpenViews(): void;
}

export class TaskBoardSettingTab extends PluginSettingTab {
  private readonly host: SettingsTabHost;

  constructor(app: App, host: SettingsTabHost & import("obsidian").Plugin) {
    super(app, host);
    this.host = host;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Task Board 設定" });

    new Setting(containerEl)
      .setName("対象フォルダ")
      .setDesc("指定したフォルダ配下のノートのみ抽出します（空欄の場合は Vault 全体）。")
      .addText((text) =>
        text
          .setPlaceholder("例: Projects")
          .setValue(this.host.settings.targetFolder)
          .onChange(async (value) => {
            this.host.settings.targetFolder = value.trim();
            await this.host.saveSettings();
            this.host.refreshOpenViews();
          })
      );

    new Setting(containerEl)
      .setName("テンプレート除外パス")
      .setDesc("除外するフォルダ／パスをカンマ区切りで指定します（大文字・小文字を区別しません）。")
      .addText((text) =>
        text
          .setPlaceholder("例: templates, archive")
          .setValue(this.host.settings.excludePaths)
          .onChange(async (value) => {
            this.host.settings.excludePaths = value;
            await this.host.saveSettings();
            this.host.refreshOpenViews();
          })
      );

    new Setting(containerEl)
      .setName("手動タスク保存先フォルダ")
      .setDesc("「＋ タスク作成」で新規作成した手動タスクノートの保存先フォルダです。")
      .addText((text) =>
        text
          .setPlaceholder("例: tasks")
          .setValue(this.host.settings.manualTaskFolder)
          .onChange(async (value) => {
            this.host.settings.manualTaskFolder = value.trim();
            await this.host.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("完了扱いとするステータス名")
      .setDesc("「完了を隠す」および期限切れ判定で完了扱いにするステータス名をカンマ区切りで指定します。")
      .addText((text) =>
        text
          .setPlaceholder("例: 完了, done, Closed")
          .setValue(this.host.settings.doneStatuses)
          .onChange(async (value) => {
            this.host.settings.doneStatuses = value;
            await this.host.saveSettings();
            this.host.refreshOpenViews();
          })
      );

    new Setting(containerEl)
      .setName("デフォルト表示ビュー")
      .setDesc("Task Board を新規タブで開いたときの初期ビューです。")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("table", "テーブル")
          .addOption("gantt", "ガントチャート")
          .setValue(this.host.settings.defaultView)
          .onChange(async (value) => {
            this.host.settings.defaultView = value as BoardViewMode;
            await this.host.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("ガントチャート初期期間レンジ")
      .setDesc("ガントチャートビューを最初に開いたときの表示期間です。")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("14", "2週間（14日）")
          .addOption("30", "1ヶ月（30日）")
          .addOption("90", "3ヶ月（90日）")
          .setValue(String(this.host.settings.defaultGanttRange))
          .onChange(async (value) => {
            const parsed = Number(value);
            this.host.settings.defaultGanttRange = (
              parsed === 30 || parsed === 90 ? parsed : 14
            ) as GanttRangeDays;
            await this.host.saveSettings();
          })
      );
  }
}
