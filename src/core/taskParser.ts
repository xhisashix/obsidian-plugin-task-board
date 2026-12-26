import type { CreateManualTaskInput, TaskBoardSettings, TaskItem, TaskSource } from "./types";

function normalizePathSlashes(rawPath: string): string {
  return rawPath
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

function asTrimmedString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return null;
}

export function parseCommaList(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function asStringArray(value: unknown): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const pushUnique = (raw: string | null): void => {
    if (!raw || seen.has(raw)) return;
    seen.add(raw);
    result.push(raw);
  };

  if (Array.isArray(value)) {
    for (const item of value) {
      pushUnique(asTrimmedString(item));
    }
    return result;
  }

  if (typeof value === "string") {
    for (const item of parseCommaList(value)) {
      pushUnique(item);
    }
    return result;
  }

  return result;
}

export function isPathExcluded(
  filePath: string,
  targetFolder: string,
  excludePaths: string[]
): boolean {
  const normFile = normalizePathSlashes(filePath).toLowerCase();

  const normTarget = normalizePathSlashes(targetFolder).toLowerCase();
  if (normTarget.length > 0) {
    if (!normFile.startsWith(`${normTarget}/`)) {
      return true;
    }
  }

  for (const rawExclude of excludePaths) {
    const exLower = normalizePathSlashes(rawExclude).toLowerCase();
    if (exLower.length === 0) continue;
    if (
      normFile === exLower ||
      normFile.startsWith(`${exLower}/`) ||
      normFile.includes(`/${exLower}/`)
    ) {
      return true;
    }
  }

  return false;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function formatUTCDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, "0");
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function normalizeDateString(value: unknown): string | null {
  if (value === null || value === undefined) return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return formatUTCDate(
      value.getUTCFullYear(),
      value.getUTCMonth() + 1,
      value.getUTCDate()
    );
  }

  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;

  const match = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|T|\s)/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return null;

  return formatUTCDate(year, month, day);
}

export function parseTaskFromFrontmatter(
  filePath: string,
  fileBasename: string,
  frontmatter: Record<string, unknown> | undefined | null,
  settings: Pick<TaskBoardSettings, "targetFolder" | "excludePaths">
): TaskItem | null {
  if (!frontmatter) return null;

  const excludeList = parseCommaList(settings.excludePaths);
  if (isPathExcluded(filePath, settings.targetFolder, excludeList)) {
    return null;
  }

  const rawType = asTrimmedString(frontmatter.type);
  const typeLower = rawType?.toLowerCase() ?? "";

  // コメント履歴ノートは issueKey の有無にかかわらず最優先で除外する
  if (typeLower === "backlog-comments") {
    return null;
  }

  const issueKey = asTrimmedString(frontmatter.issueKey);
  let source: TaskSource | null = null;
  if (issueKey !== null) {
    source = "backlog";
  } else if (typeLower === "task") {
    source = "manual";
  }

  if (source === null) {
    return null;
  }

  const projectKey = asTrimmedString(frontmatter.projectKey) ?? "";
  const projectName = asTrimmedString(frontmatter.projectName) ?? (projectKey || "未分類");
  const title = asTrimmedString(frontmatter.title) ?? fileBasename;
  const status = asTrimmedString(frontmatter.status) ?? "未対応";
  const assignee = asTrimmedString(frontmatter.assignee) ?? "";
  const issueType = asTrimmedString(frontmatter.issueType) ?? (source === "manual" ? "タスク" : "");
  const priority = asTrimmedString(frontmatter.priority) ?? "";
  const categories = asStringArray(frontmatter.categories);
  const milestones = asStringArray(frontmatter.milestones);
  const parentIssueKey = asTrimmedString(frontmatter.parentIssueKey);
  const startDate = normalizeDateString(frontmatter.startDate);
  const dueDate = normalizeDateString(frontmatter.dueDate);
  const url = asTrimmedString(frontmatter.url);
  const backlogUpdatedAt = asTrimmedString(frontmatter.backlogUpdatedAt);
  const syncedStatus = asTrimmedString(frontmatter.syncedStatus);
  const syncedDescriptionHash = asTrimmedString(frontmatter.syncedDescriptionHash);

  return {
    id: filePath,
    filePath,
    fileBasename,
    source,
    issueKey,
    parentIssueKey,
    projectKey,
    projectName,
    title,
    status,
    assignee,
    issueType,
    priority,
    categories,
    milestones,
    startDate,
    dueDate,
    url,
    backlogUpdatedAt,
    syncedStatus,
    syncedDescriptionHash,
  };
}

export function sanitizeFilename(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|#^\[\]]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^-+|-+$/g, "")
    .replace(/\.+$/g, "")
    .trim();
  return cleaned.length > 0 ? cleaned : "task";
}

function yamlQuote(value: string): string {
  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, " ");
  return `"${escaped}"`;
}

export function buildManualTaskMarkdown(input: CreateManualTaskInput): string {
  const lines: string[] = ["---", "type: task"];

  if (input.projectKey.trim()) {
    lines.push(`projectKey: ${yamlQuote(input.projectKey.trim())}`);
  }
  lines.push(`projectName: ${yamlQuote(input.projectName.trim() || "未分類")}`);
  lines.push(`title: ${yamlQuote(input.title.trim())}`);
  lines.push(`status: ${yamlQuote(input.status.trim() || "未対応")}`);

  if (input.assignee.trim()) {
    lines.push(`assignee: ${yamlQuote(input.assignee.trim())}`);
  }
  if (input.issueType.trim()) {
    lines.push(`issueType: ${yamlQuote(input.issueType.trim())}`);
  }
  if (input.priority.trim()) {
    lines.push(`priority: ${yamlQuote(input.priority.trim())}`);
  }

  const categories = asStringArray(input.categories);
  if (categories.length === 0) {
    lines.push("categories: []");
  } else {
    lines.push("categories:");
    for (const category of categories) {
      lines.push(`  - ${yamlQuote(category)}`);
    }
  }

  const milestones = asStringArray(input.milestones);
  if (milestones.length === 0) {
    lines.push("milestones: []");
  } else {
    lines.push("milestones:");
    for (const milestone of milestones) {
      lines.push(`  - ${yamlQuote(milestone)}`);
    }
  }

  const startDate = normalizeDateString(input.startDate);
  const dueDate = normalizeDateString(input.dueDate);
  if (startDate) {
    lines.push(`startDate: ${startDate}`);
  }
  if (dueDate) {
    lines.push(`dueDate: ${dueDate}`);
  }

  lines.push("---", "", `# ${input.title.trim()}`, "");
  return lines.join("\n");
}

export function extractFrontmatterYaml(markdown: string): string | null {
  const match = markdown.match(/^---\r?\n(?:([\s\S]*?)\r?\n)?---(?:\r?\n|$)/);
  if (!match) {
    return null;
  }
  const yaml = (match[1] ?? "").trim();
  return yaml.length > 0 ? yaml : null;
}

export function stripFrontmatter(markdown: string): string {
  const match = markdown.match(/^---\r?\n(?:[\s\S]*?\r?\n)?---(?:\r?\n|$)/);
  if (!match) {
    return markdown;
  }
  return markdown.slice(match[0].length).replace(/^(?:\r?\n)+/, "");
}
