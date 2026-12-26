import type { HierarchyItem, SortKey, TaskFilterState, TaskItem } from "./types";

const PRIORITY_RANK: Record<string, number> = {
  最優先: 0,
  urgent: 0,
  高: 1,
  high: 1,
  中: 2,
  medium: 2,
  normal: 2,
  低: 3,
  low: 3,
};

const STATUS_RANK: Record<string, number> = {
  未対応: 1,
  open: 1,
  todo: 1,
  処理中: 2,
  "in progress": 2,
  処理済み: 3,
  resolved: 3,
  完了: 4,
  done: 4,
  closed: 4,
};

export function isDoneStatus(status: string, doneStatuses: string[]): boolean {
  const normalized = status.trim().toLowerCase();
  return doneStatuses.some((item) => item.trim().toLowerCase() === normalized);
}

export function isResolvedOrDoneStatus(status: string, doneStatuses: string[]): boolean {
  if (isDoneStatus(status, doneStatuses)) return true;
  const normalized = status.trim().toLowerCase();
  return normalized === "処理済み" || normalized === "resolved";
}

export function filterTasks(
  tasks: TaskItem[],
  state: Pick<
    TaskFilterState,
    | "view"
    | "project"
    | "status"
    | "assignee"
    | "category"
    | "milestone"
    | "source"
    | "query"
    | "hideDone"
    | "hideUndated"
  >,
  doneStatuses: string[]
): TaskItem[] {
  const query = state.query.trim().toLowerCase();

  return tasks.filter((task) => {
    if (state.hideDone && isDoneStatus(task.status, doneStatuses)) {
      return false;
    }
    if (state.view === "gantt" && state.hideUndated && !task.startDate && !task.dueDate) {
      return false;
    }
    if (state.project !== "all" && task.projectName !== state.project) {
      return false;
    }
    if (state.status !== "all" && task.status !== state.status) {
      return false;
    }
    if (state.assignee !== "all" && task.assignee !== state.assignee) {
      return false;
    }
    if (state.category !== "all" && !task.categories.includes(state.category)) {
      return false;
    }
    if (state.milestone !== "all" && !task.milestones.includes(state.milestone)) {
      return false;
    }
    if (state.source !== "all" && task.source !== state.source) {
      return false;
    }
    if (query.length > 0) {
      const haystack = [
        task.issueKey ?? "",
        task.title,
        task.projectName,
        task.assignee,
        ...task.categories,
        ...task.milestones,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

function getSortValue(task: TaskItem, sortKey: SortKey): string | number | null {
  switch (sortKey) {
    case "priority": {
      const raw = task.priority.trim();
      if (raw.length === 0) return null;
      const rank = PRIORITY_RANK[raw.toLowerCase()];
      return rank !== undefined ? rank : 100 + raw.charCodeAt(0);
    }
    case "status": {
      const raw = task.status.trim();
      if (raw.length === 0) return null;
      const rank = STATUS_RANK[raw.toLowerCase()];
      return rank !== undefined ? rank : raw;
    }
    case "startDate":
      return task.startDate;
    case "dueDate":
      return task.dueDate;
  }
}

export function sortTasks(tasks: TaskItem[], sortKey: SortKey, sortAsc: boolean): TaskItem[] {
  const copy = [...tasks];
  copy.sort((a, b) => {
    const av = getSortValue(a, sortKey);
    const bv = getSortValue(b, sortKey);

    if (av === null && bv !== null) return 1;
    if (bv === null && av !== null) return -1;

    if (av !== null && bv !== null) {
      let cmp = 0;
      if (typeof av === "number" && typeof bv === "number") {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv), "ja");
      }
      if (cmp !== 0) {
        return sortAsc ? cmp : -cmp;
      }
    }

    const tieA = a.issueKey ?? a.title;
    const tieB = b.issueKey ?? b.title;
    return tieA.localeCompare(tieB, "ja");
  });
  return copy;
}

export function groupTasksByProject(tasks: TaskItem[]): Map<string, TaskItem[]> {
  const groups = new Map<string, TaskItem[]>();
  for (const task of tasks) {
    const list = groups.get(task.projectName);
    if (list) {
      list.push(task);
    } else {
      groups.set(task.projectName, [task]);
    }
  }
  return groups;
}

export function orderWithHierarchy(tasks: TaskItem[]): HierarchyItem[] {
  const presentKeys = new Set<string>();
  for (const task of tasks) {
    if (task.issueKey) {
      presentKeys.add(task.issueKey);
    }
  }

  const childrenByParent = new Map<string, TaskItem[]>();
  const roots: TaskItem[] = [];

  for (const task of tasks) {
    const parentKey = task.parentIssueKey;
    const hasValidParent =
      parentKey !== null &&
      parentKey !== task.issueKey &&
      presentKeys.has(parentKey);

    if (hasValidParent && parentKey !== null) {
      const siblings = childrenByParent.get(parentKey);
      if (siblings) {
        siblings.push(task);
      } else {
        childrenByParent.set(parentKey, [task]);
      }
    } else {
      roots.push(task);
    }
  }

  const ordered: HierarchyItem[] = [];
  const visited = new Set<string>();

  const visit = (task: TaskItem, depth: number): void => {
    if (visited.has(task.id)) return;
    visited.add(task.id);
    ordered.push({ task, isChild: depth > 0, depth });

    if (task.issueKey) {
      const children = childrenByParent.get(task.issueKey);
      if (children) {
        for (const child of children) {
          visit(child, depth + 1);
        }
      }
    }
  };

  for (const root of roots) {
    visit(root, 0);
  }

  // 循環参照などで未訪問となったタスクをルート扱いで回収し、1件も欠落させない
  for (const task of tasks) {
    if (!visited.has(task.id)) {
      visit(task, 0);
    }
  }

  return ordered;
}

export interface FilterOptions {
  projects: string[];
  statuses: string[];
  assignees: string[];
  categories: string[];
  milestones: string[];
}

export function extractFilterOptions(tasks: TaskItem[]): FilterOptions {
  const projects = new Set<string>();
  const statuses = new Set<string>();
  const assignees = new Set<string>();
  const categories = new Set<string>();
  const milestones = new Set<string>();

  for (const task of tasks) {
    if (task.projectName) projects.add(task.projectName);
    if (task.status) statuses.add(task.status);
    if (task.assignee) assignees.add(task.assignee);
    for (const category of task.categories) {
      if (category) categories.add(category);
    }
    for (const milestone of task.milestones) {
      if (milestone) milestones.add(milestone);
    }
  }

  const compare = (a: string, b: string) => a.localeCompare(b, "ja");
  return {
    projects: Array.from(projects).sort(compare),
    statuses: Array.from(statuses).sort(compare),
    assignees: Array.from(assignees).sort(compare),
    categories: Array.from(categories).sort(compare),
    milestones: Array.from(milestones).sort(compare),
  };
}

export function filterFolderSuggestions(
  folders: string[],
  query: string,
  limit = 50
): string[] {
  const uniqueFolders = Array.from(
    new Set(folders.map((folder) => folder.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean))
  );
  const q = query.trim().replace(/^\/+/, "").toLowerCase();

  if (q.length === 0) {
    return ["", ...uniqueFolders].slice(0, limit);
  }

  const prefixMatches: string[] = [];
  const segmentMatches: string[] = [];
  const partialMatches: string[] = [];

  for (const folder of uniqueFolders) {
    const lower = folder.toLowerCase();
    if (lower.startsWith(q)) {
      prefixMatches.push(folder);
    } else if (lower.includes(`/${q}`)) {
      segmentMatches.push(folder);
    } else if (lower.includes(q)) {
      partialMatches.push(folder);
    }
  }

  const results: string[] = [];
  if (
    "vault ルート".includes(q) ||
    "ルート".includes(q) ||
    q === "root" ||
    query.trim() === "/"
  ) {
    results.push("");
  }

  results.push(...prefixMatches, ...segmentMatches, ...partialMatches);
  return results.slice(0, limit);
}
