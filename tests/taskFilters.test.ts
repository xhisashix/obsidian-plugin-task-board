import { describe, expect, it } from "vitest";
import {
  extractFilterOptions,
  filterFolderSuggestions,
  filterTasks,
  groupTasksByProject,
  orderWithHierarchy,
  sortTasks,
} from "../src/core/taskFilters";
import type { TaskItem } from "../src/core/types";

function makeTask(overrides: Partial<TaskItem> & { id: string }): TaskItem {
  return {
    filePath: `${overrides.id}.md`,
    fileBasename: overrides.id,
    source: overrides.issueKey ? "backlog" : "manual",
    issueKey: null,
    parentIssueKey: null,
    projectKey: "PRJ",
    projectName: "基幹システム改修",
    title: overrides.id,
    status: "未対応",
    assignee: "岩本",
    issueType: "タスク",
    priority: "中",
    categories: [],
    milestones: [],
    startDate: "2026-12-20",
    dueDate: "2026-12-25",
    url: null,
    backlogUpdatedAt: null,
    syncedStatus: null,
    syncedDescriptionHash: null,
    ...overrides,
  };
}

const baseFilter = {
  view: "table" as const,
  project: "all",
  status: "all",
  assignee: "all",
  category: "all",
  milestone: "all",
  source: "all" as const,
  query: "",
  hideDone: true,
  hideUndated: false,
};

describe("taskFilters", () => {
  const sampleTasks: TaskItem[] = [
    makeTask({
      id: "t1",
      issueKey: "PRJ-101",
      title: "親タスク",
      status: "処理中",
      priority: "高",
      categories: ["認証", "API"],
      milestones: ["v1.0"],
      dueDate: "2026-12-23",
    }),
    makeTask({
      id: "t2",
      issueKey: "PRJ-102",
      parentIssueKey: "PRJ-101",
      title: "子タスクA",
      status: "未対応",
      priority: "中",
      assignee: "佐藤",
      categories: ["フロントエンド"],
      milestones: ["v1.0", "β版"],
      dueDate: "2026-12-28",
    }),
    makeTask({
      id: "t3",
      source: "manual",
      projectKey: "INTERNAL",
      projectName: "社内改善",
      title: "日程なしメモ",
      status: "未対応",
      priority: "低",
      startDate: null,
      dueDate: null,
    }),
    makeTask({
      id: "t4",
      issueKey: "OPS-208",
      projectKey: "OPS",
      projectName: "運用保守",
      title: "完了済み作業",
      status: "完了",
      assignee: "鈴木",
      dueDate: "2026-12-17",
    }),
  ];

  describe("filterTasks", () => {
    it("hides done statuses when hideDone is true", () => {
      const done = ["完了", "done", "Closed"];
      const result = filterTasks(sampleTasks, baseFilter, done);
      expect(result.map((t) => t.id)).toEqual(["t1", "t2", "t3"]);
    });

    it("hides undated tasks only in gantt view when hideUndated is true", () => {
      const done = ["完了"];
      const inTable = filterTasks(sampleTasks, { ...baseFilter, view: "table", hideUndated: true }, done);
      const inGantt = filterTasks(sampleTasks, { ...baseFilter, view: "gantt", hideUndated: true }, done);
      expect(inTable.map((t) => t.id)).toContain("t3");
      expect(inGantt.map((t) => t.id)).not.toContain("t3");
    });

    it("filters by project, status, assignee, source, and keyword query", () => {
      const done = ["完了"];
      expect(
        filterTasks(sampleTasks, { ...baseFilter, project: "社内改善" }, done).map((t) => t.id)
      ).toEqual(["t3"]);
      expect(
        filterTasks(sampleTasks, { ...baseFilter, status: "処理中" }, done).map((t) => t.id)
      ).toEqual(["t1"]);
      expect(
        filterTasks(sampleTasks, { ...baseFilter, assignee: "佐藤" }, done).map((t) => t.id)
      ).toEqual(["t2"]);
      expect(
        filterTasks(sampleTasks, { ...baseFilter, source: "manual" }, done).map((t) => t.id)
      ).toEqual(["t3"]);
      expect(
        filterTasks(sampleTasks, { ...baseFilter, query: "prj-102" }, done).map((t) => t.id)
      ).toEqual(["t2"]);
      expect(
        filterTasks(sampleTasks, { ...baseFilter, category: "認証" }, done).map((t) => t.id)
      ).toEqual(["t1"]);
      expect(
        filterTasks(sampleTasks, { ...baseFilter, milestone: "β版" }, done).map((t) => t.id)
      ).toEqual(["t2"]);
      expect(
        filterTasks(sampleTasks, { ...baseFilter, query: "フロントエンド" }, done).map((t) => t.id)
      ).toEqual(["t2"]);
      expect(
        filterTasks(sampleTasks, { ...baseFilter, query: "β版" }, done).map((t) => t.id)
      ).toEqual(["t2"]);
    });
  });

  describe("sortTasks", () => {
    it("sorts by priority rank and keeps empty dates at the end", () => {
      const byPriorityAsc = sortTasks(sampleTasks, "priority", true);
      expect(byPriorityAsc[0].id).toBe("t1");
      expect(byPriorityAsc[byPriorityAsc.length - 1].id).toBe("t3");

      const byDueAsc = sortTasks(sampleTasks, "dueDate", true);
      expect(byDueAsc.map((t) => t.id)).toEqual(["t4", "t1", "t2", "t3"]);

      const byDueDesc = sortTasks(sampleTasks, "dueDate", false);
      expect(byDueDesc.map((t) => t.id)).toEqual(["t2", "t1", "t4", "t3"]);
    });
  });

  describe("orderWithHierarchy", () => {
    it("indents child directly under parent", () => {
      const ordered = orderWithHierarchy([sampleTasks[1], sampleTasks[0]]);
      expect(ordered.map((item) => ({ id: item.task.id, isChild: item.isChild }))).toEqual([
        { id: "t1", isChild: false },
        { id: "t2", isChild: true },
      ]);
    });

    it("keeps child visible as root when parent is filtered out", () => {
      const onlyChild = orderWithHierarchy([sampleTasks[1]]);
      expect(onlyChild).toHaveLength(1);
      expect(onlyChild[0].task.id).toBe("t2");
      expect(onlyChild[0].isChild).toBe(false);
    });

    it("handles cyclic parent references without losing tasks", () => {
      const a = makeTask({ id: "a", issueKey: "CYC-1", parentIssueKey: "CYC-2" });
      const b = makeTask({ id: "b", issueKey: "CYC-2", parentIssueKey: "CYC-1" });
      const ordered = orderWithHierarchy([a, b]);
      expect(ordered.map((x) => x.task.id).sort()).toEqual(["a", "b"]);
    });
  });

  describe("groupTasksByProject & extractFilterOptions", () => {
    it("groups tasks by projectName and extracts unique filter options", () => {
      const groups = groupTasksByProject(sampleTasks);
      expect(groups.get("基幹システム改修")).toHaveLength(2);
      expect(groups.get("社内改善")).toHaveLength(1);
      expect(groups.get("運用保守")).toHaveLength(1);

      const options = extractFilterOptions(sampleTasks);
      expect(options.projects).toHaveLength(3);
      expect(options.statuses).toContain("処理中");
      expect(options.assignees).toContain("佐藤");
      expect(options.categories).toEqual(["API", "フロントエンド", "認証"]);
      expect(options.milestones).toEqual(["v1.0", "β版"]);
    });
  });

  describe("filterFolderSuggestions", () => {
    const folders = ["archive/old-app", "projects/app", "app-docs", "tasks", "notes/my-app"];

    it("returns Vault root followed by folders for empty query", () => {
      expect(filterFolderSuggestions(folders, "")).toEqual(["", ...folders]);
      expect(filterFolderSuggestions(folders, "   ")).toEqual(["", ...folders]);
    });

    it("prioritizes prefix, then segment prefix, then partial match case-insensitively", () => {
      expect(filterFolderSuggestions(folders, "APP")).toEqual([
        "app-docs",
        "projects/app",
        "archive/old-app",
        "notes/my-app",
      ]);
    });

    it("includes Vault root when matching root keywords", () => {
      expect(filterFolderSuggestions(folders, "ルート")).toEqual([""]);
      expect(filterFolderSuggestions(folders, "vault")).toEqual([""]);
      expect(filterFolderSuggestions(folders, "/")).toEqual(["", ...folders]);
    });
  });
});
