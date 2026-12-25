export type TaskSource = "backlog" | "manual";

export type BoardViewMode = "table" | "gantt";

export type GanttRangeDays = 14 | 30 | 90;

export type SortKey = "status" | "priority" | "startDate" | "dueDate";

export interface TaskItem {
  id: string;
  filePath: string;
  fileBasename: string;
  source: TaskSource;
  issueKey: string | null;
  parentIssueKey: string | null;
  projectKey: string;
  projectName: string;
  title: string;
  status: string;
  assignee: string;
  issueType: string;
  priority: string;
  categories: string[];
  milestones: string[];
  startDate: string | null;
  dueDate: string | null;
  url: string | null;
  backlogUpdatedAt: string | null;
  syncedStatus: string | null;
  syncedDescriptionHash: string | null;
}

export interface TaskBoardSettings {
  targetFolder: string;
  excludePaths: string;
  manualTaskFolder: string;
  doneStatuses: string;
  defaultView: BoardViewMode;
  defaultGanttRange: GanttRangeDays;
  previewDrawerWidth: number;
}

export interface TaskFilterState {
  view: BoardViewMode;
  project: string;
  status: string;
  assignee: string;
  category: string;
  milestone: string;
  source: "all" | TaskSource;
  query: string;
  hideDone: boolean;
  hideUndated: boolean;
  groupByProject: boolean;
  sortKey: SortKey;
  sortAsc: boolean;
  ganttRange: GanttRangeDays;
  ganttOffsetDays: number;
  collapsedProjects: Record<string, boolean>;
}

export interface HierarchyItem {
  task: TaskItem;
  isChild: boolean;
  depth: number;
}

export interface CreateManualTaskInput {
  folder: string;
  title: string;
  projectName: string;
  projectKey: string;
  status: string;
  priority: string;
  assignee: string;
  issueType: string;
  categories: string[];
  milestones: string[];
  startDate: string;
  dueDate: string;
  openAfterCreate: boolean;
}
