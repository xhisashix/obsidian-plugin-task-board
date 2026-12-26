import { normalizePath, parseYaml, TFolder, type App, type TFile } from "obsidian";
import {
  buildManualTaskMarkdown,
  extractFrontmatterYaml,
  isPathExcluded,
  parseCommaList,
  parseTaskFromFrontmatter,
  sanitizeFilename,
} from "../core/taskParser";
import type { CreateManualTaskInput, TaskBoardSettings, TaskItem } from "../core/types";

export function loadTasksFromVault(app: App, settings: TaskBoardSettings): TaskItem[] {
  const files = app.vault.getMarkdownFiles();
  const tasks: TaskItem[] = [];

  for (const file of files) {
    const cache = app.metadataCache.getFileCache(file);
    const frontmatter = cache?.frontmatter as Record<string, unknown> | undefined;
    const item = parseTaskFromFrontmatter(file.path, file.basename, frontmatter, settings);
    if (item) {
      tasks.push(item);
    }
  }

  return tasks;
}

export async function loadTasksFromVaultFresh(
  app: App,
  settings: TaskBoardSettings
): Promise<TaskItem[]> {
  const files = app.vault.getMarkdownFiles();
  const excludeList = parseCommaList(settings.excludePaths);
  const candidateFiles = files.filter(
    (file) => !isPathExcluded(file.path, settings.targetFolder, excludeList)
  );

  const tasks: TaskItem[] = [];
  for (const file of candidateFiles) {
    let frontmatter: Record<string, unknown> | undefined;
    try {
      const content = await app.vault.read(file);
      const yaml = extractFrontmatterYaml(content);
      if (yaml === null) {
        continue;
      }
      const parsed = parseYaml(yaml) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        frontmatter = parsed as Record<string, unknown>;
      }
    } catch {
      const cache = app.metadataCache.getFileCache(file);
      frontmatter = cache?.frontmatter as Record<string, unknown> | undefined;
    }

    const item = parseTaskFromFrontmatter(file.path, file.basename, frontmatter, settings);
    if (item) {
      tasks.push(item);
    }
  }

  return tasks;
}

export function listVaultFolders(app: App): string[] {
  const seen = new Set<string>();
  for (const file of app.vault.getAllLoadedFiles()) {
    if (file instanceof TFolder) {
      const normalized = file.path === "/" ? "" : normalizePath(file.path).replace(/^\/+|\/+$/g, "");
      if (normalized) {
        seen.add(normalized);
      }
    }
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b, "ja"));
}

async function ensureFolderExists(app: App, folderPath: string): Promise<void> {
  const normalized = normalizePath(folderPath).replace(/^\/+|\/+$/g, "");
  if (!normalized || normalized === ".") return;

  const segments = normalized.split("/");
  let current = "";
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment;
    const existing = app.vault.getAbstractFileByPath(current);
    if (!existing) {
      await app.vault.createFolder(current);
    }
  }
}

export async function createManualTaskNote(
  app: App,
  _settings: TaskBoardSettings,
  input: CreateManualTaskInput
): Promise<TFile> {
  const rawFolder = input.folder.trim();
  const normalizedFolder = rawFolder ? normalizePath(rawFolder).replace(/^\/+|\/+$/g, "") : "";
  if (normalizedFolder && normalizedFolder !== ".") {
    await ensureFolderExists(app, normalizedFolder);
  }

  const baseName = sanitizeFilename(input.title);
  const folderPrefix = normalizedFolder && normalizedFolder !== "." ? `${normalizedFolder}/` : "";
  let candidatePath = normalizePath(`${folderPrefix}${baseName}.md`);
  let counter = 2;

  while (app.vault.getAbstractFileByPath(candidatePath)) {
    candidatePath = normalizePath(`${folderPrefix}${baseName} (${counter}).md`);
    counter += 1;
  }

  const content = buildManualTaskMarkdown(input);
  return app.vault.create(candidatePath, content);
}
