import { AbstractInputSuggest, type App } from "obsidian";
import { filterFolderSuggestions } from "../core/taskFilters";

export class FolderSuggest extends AbstractInputSuggest<string> {
  private readonly knownFolders: Set<string>;
  private readonly candidateFolders: string[];

  constructor(
    app: App,
    inputEl: HTMLInputElement,
    existingFolders: string[],
    defaultFolder = ""
  ) {
    super(app, inputEl);
    const normalizedExisting = existingFolders
      .map((folder) => folder.trim().replace(/^\/+|\/+$/g, ""))
      .filter(Boolean);
    this.knownFolders = new Set(normalizedExisting);

    const normalizedDefault = defaultFolder.trim().replace(/^\/+|\/+$/g, "");
    this.candidateFolders =
      normalizedDefault && !this.knownFolders.has(normalizedDefault)
        ? [normalizedDefault, ...normalizedExisting]
        : normalizedExisting;
  }

  protected getSuggestions(query: string): string[] {
    return filterFolderSuggestions(this.candidateFolders, query);
  }

  renderSuggestion(value: string, el: HTMLElement): void {
    if (value === "") {
      el.createSpan({ text: "(Vault ルート)", cls: "tb-suggest-root" });
      return;
    }

    el.createSpan({ text: value });
    if (!this.knownFolders.has(value)) {
      el.createSpan({ text: "（新規作成）", cls: "tb-suggest-new" });
    }
  }

  selectSuggestion(value: string, _evt: MouseEvent | KeyboardEvent): void {
    this.setValue(value);
    this.close();
  }
}
