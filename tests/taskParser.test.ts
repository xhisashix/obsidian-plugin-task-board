import { describe, expect, it } from "vitest";
import {
  buildManualTaskMarkdown,
  extractFrontmatterYaml,
  isPathExcluded,
  normalizeDateString,
  parseTaskFromFrontmatter,
  sanitizeFilename,
  stripFrontmatter,
} from "../src/core/taskParser";

const defaultSettings = {
  targetFolder: "",
  excludePaths: "templates",
};

describe("taskParser", () => {
  describe("normalizeDateString", () => {
    it("normalizes ISO strings, slashes, timestamps, and Date objects", () => {
      expect(normalizeDateString("2026-12-24")).toBe("2026-12-24");
      expect(normalizeDateString("2026/1/5")).toBe("2026-01-05");
      expect(normalizeDateString("2026-12-24T09:30:00Z")).toBe("2026-12-24");
      expect(normalizeDateString(new Date(Date.UTC(2026, 11, 24)))).toBe("2026-12-24");
    });

    it("rejects empty or invalid calendar dates", () => {
      expect(normalizeDateString("")).toBeNull();
      expect(normalizeDateString(null)).toBeNull();
      expect(normalizeDateString("2026-02-30")).toBeNull();
      expect(normalizeDateString("not-a-date")).toBeNull();
    });
  });

  describe("isPathExcluded", () => {
    it("excludes paths matching excludePaths case-insensitively", () => {
      expect(isPathExcluded("Templates/task.md", "", ["templates"])).toBe(true);
      expect(isPathExcluded("docs/TEMPLATES/task.md", "", ["templates"])).toBe(true);
      expect(isPathExcluded("tasks/my-template.md", "", ["templates"])).toBe(false);
    });

    it("respects targetFolder with segment boundary matching", () => {
      expect(isPathExcluded("projects/PRJ-1.md", "Projects", [])).toBe(false);
      expect(isPathExcluded("projects-old/PRJ-1.md", "Projects", [])).toBe(true);
      expect(isPathExcluded("other/PRJ-1.md", "Projects", [])).toBe(true);
    });
  });

  describe("parseTaskFromFrontmatter", () => {
    it("parses Backlog issue note when issueKey exists", () => {
      const task = parseTaskFromFrontmatter(
        "backlog/PRJ-101.md",
        "PRJ-101",
        {
          issueKey: "PRJ-101",
          parentIssueKey: "PRJ-100",
          projectKey: "PRJ",
          projectName: "基幹システム改修",
          title: "認証API仕様書のレビュー",
          status: "処理中",
          assignee: "岩本",
          issueType: "課題",
          priority: "高",
          categories: ["認証", "API", "認証", "  "],
          milestones: ["v1.0", "リリース判定"],
          startDate: "2026-12-20",
          dueDate: "2026-12-23",
          url: "https://example.backlog.com/view/PRJ-101",
        },
        defaultSettings
      );

      expect(task).not.toBeNull();
      expect(task?.source).toBe("backlog");
      expect(task?.issueKey).toBe("PRJ-101");
      expect(task?.parentIssueKey).toBe("PRJ-100");
      expect(task?.projectName).toBe("基幹システム改修");
      expect(task?.categories).toEqual(["認証", "API"]);
      expect(task?.milestones).toEqual(["v1.0", "リリース判定"]);
      expect(task?.startDate).toBe("2026-12-20");
      expect(task?.dueDate).toBe("2026-12-23");
    });

    it("parses manual task note when type is task and falls back to fileBasename for title", () => {
      const task = parseTaskFromFrontmatter(
        "tasks/design-review.md",
        "design-review",
        {
          type: "task",
          projectName: "社内改善",
          status: "未対応",
        },
        defaultSettings
      );

      expect(task).not.toBeNull();
      expect(task?.source).toBe("manual");
      expect(task?.issueKey).toBeNull();
      expect(task?.title).toBe("design-review");
      expect(task?.projectName).toBe("社内改善");
      expect(task?.categories).toEqual([]);
      expect(task?.milestones).toEqual([]);
    });

    it("excludes type: backlog-comments even when issueKey is present", () => {
      const task = parseTaskFromFrontmatter(
        "comment/PRJ-101_comments.md",
        "PRJ-101_comments",
        {
          issueKey: "PRJ-101",
          type: "backlog-comments",
          syncedAt: "2026-12-24",
        },
        defaultSettings
      );

      expect(task).toBeNull();
    });

    it("excludes unrelated markdown notes without issueKey or type: task", () => {
      const task = parseTaskFromFrontmatter(
        "notes/meeting.md",
        "meeting",
        { title: "定例会議メモ", tags: ["meeting"] },
        defaultSettings
      );
      expect(task).toBeNull();
    });

    it("excludes notes inside template folder case-insensitively", () => {
      const task = parseTaskFromFrontmatter(
        "Templates/TaskTemplate.md",
        "TaskTemplate",
        { type: "task", title: "テンプレート" },
        defaultSettings
      );
      expect(task).toBeNull();
    });

    it("filters by targetFolder when specified", () => {
      const settings = { targetFolder: "Work", excludePaths: "templates" };
      expect(
        parseTaskFromFrontmatter("Work/PRJ-1.md", "PRJ-1", { issueKey: "PRJ-1" }, settings)
      ).not.toBeNull();
      expect(
        parseTaskFromFrontmatter("Personal/PRJ-2.md", "PRJ-2", { issueKey: "PRJ-2" }, settings)
      ).toBeNull();
    });
  });

  describe("sanitizeFilename and buildManualTaskMarkdown", () => {
    it("sanitizes forbidden filename characters", () => {
      expect(sanitizeFilename('API/設計:レビュー*?"<>|')).toBe("API-設計-レビュー");
      expect(sanitizeFilename("   ")).toBe("task");
    });

    it("builds valid YAML frontmatter markdown for manual task", () => {
      const md = buildManualTaskMarkdown({
        folder: "tasks",
        title: "設計レビュー",
        projectName: "社内改善",
        projectKey: "INTERNAL",
        status: "未対応",
        priority: "中",
        assignee: "岩本",
        issueType: "タスク",
        categories: ["API", "フロントエンド"],
        milestones: ["v1.0"],
        startDate: "2026-12-24",
        dueDate: "2026-12-28",
        openAfterCreate: false,
      });

      expect(md).toContain("type: task");
      expect(md).toContain('projectKey: "INTERNAL"');
      expect(md).toContain('projectName: "社内改善"');
      expect(md).toContain('title: "設計レビュー"');
      expect(md).toContain('categories:\n  - "API"\n  - "フロントエンド"');
      expect(md).toContain('milestones:\n  - "v1.0"');
      expect(md).toContain("startDate: 2026-12-24");
      expect(md).toContain("dueDate: 2026-12-28");
      expect(md).toContain("# 設計レビュー");

      const emptyMd = buildManualTaskMarkdown({
        folder: "tasks",
        title: "カテゴリなし",
        projectName: "社内改善",
        projectKey: "",
        status: "未対応",
        priority: "",
        assignee: "",
        issueType: "タスク",
        categories: [],
        milestones: [],
        startDate: "",
        dueDate: "",
        openAfterCreate: false,
      });

      expect(emptyMd).toContain("categories: []");
      expect(emptyMd).toContain("milestones: []");
    });
  });

  describe("extractFrontmatterYaml", () => {
    it("extracts YAML body for standard and CRLF frontmatter", () => {
      expect(extractFrontmatterYaml("---\ntitle: Test\nstatus: 未対応\n---\n\nBody")).toBe(
        "title: Test\nstatus: 未対応"
      );
      expect(extractFrontmatterYaml("---\r\ntitle: Test\r\n---\r\nBody")).toBe("title: Test");
    });

    it("returns null when frontmatter is missing or empty", () => {
      expect(extractFrontmatterYaml("# Plain note")).toBeNull();
      expect(extractFrontmatterYaml("---\n---\nBody")).toBeNull();
      expect(extractFrontmatterYaml("---\n   \n---\nBody")).toBeNull();
    });
  });

  describe("stripFrontmatter", () => {
    it("removes YAML frontmatter and leading blank lines", () => {
      const md = "---\ntitle: Test\nstatus: 未対応\n---\n\n# Heading\n\nBody";
      expect(stripFrontmatter(md)).toBe("# Heading\n\nBody");
    });

    it("handles CRLF and empty frontmatter", () => {
      const crlf = "---\r\ntitle: Test\r\n---\r\n\r\nBody";
      expect(stripFrontmatter(crlf)).toBe("Body");
      const emptyFm = "---\n---\nBody";
      expect(stripFrontmatter(emptyFm)).toBe("Body");
    });

    it("returns content unchanged when no frontmatter exists", () => {
      const plain = "# Just a note\n\nHello";
      expect(stripFrontmatter(plain)).toBe(plain);
    });
  });
});
