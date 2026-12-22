import {
  Client,
  isFullBlock,
  isFullPage,
  isFullDatabase,
  iteratePaginatedAPI,
  type PageObjectResponse,
  type DatabaseObjectResponse,
  type BlockObjectResponse,
} from "@notionhq/client";
import dotenv from "dotenv";

dotenv.config();

let nextRequestAt = 0;

async function rateLimitedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const now = Date.now();
  const scheduledAt = Math.max(now, nextRequestAt);
  nextRequestAt = scheduledAt + 400;
  const delay = scheduledAt - now;
  if (delay > 0) {
    await new Promise<void>((resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(signal.reason ?? new DOMException("The operation was aborted", "AbortError"));
        return;
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", abort);
        resolve();
      }, delay);
      const abort = () => {
        clearTimeout(timer);
        reject(signal?.reason ?? new DOMException("The operation was aborted", "AbortError"));
      };
      signal?.addEventListener("abort", abort, { once: true });
    });
  }
  return fetch(input, init);
}

export const notion = new Client({
  auth: process.env.NOTION_API_KEY,
  notionVersion: "2026-03-11",
  timeoutMs: 30_000,
  fetch: rateLimitedFetch,
});

let readOnly = false;

export function setReadOnly(value: boolean): void {
  readOnly = value;
}

function assertWritable(action: string): void {
  if (readOnly) {
    throw new Error(`read-only mode: cannot ${action}`);
  }
}

async function requestNotion<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = process.env.NOTION_API_KEY;
  if (!token) throw new Error("NOTION_API_KEY is required");
  const response = await rateLimitedFetch(`https://api.notion.com/v1${path}`, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(30_000),
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "Notion-Version": "2026-03-11",
      ...init.headers,
    },
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Notion API ${response.status}: ${body}`);
  }
  return response.json() as Promise<T>;
}


export type ObjectType = "page" | "database";

export interface PageNode {
  title: string;
  id: string;
  parentId: string | null;
  objectType: ObjectType;
  icon?: string;
  pageNode?: PageNode[];
}

export interface ParentNode {
  workspaceTitle: string;
  pageNode: PageNode[];
}

export interface DataSourceInfo {
  id: string;
  title: string;
  propertyNames: string[];
}

export interface DataSourcePage {
  pages: PageObjectResponse[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface WorkspaceSearchResult {
  id: string;
  title: string;
  objectType: ObjectType;
  lastEditedTime: string;
}

export interface Comment {
  id: string;
  discussionId: string;
  author: string;
  text: string;
  createdTime: string;
}

export interface NotionView {
  id: string;
  name: string;
  type: string;
}

export interface FilterPropertyInfo {
  name: string;
  type: "status" | "select" | "multi_select" | "checkbox" | "date";
  options: string[];
}

export interface ViewPage {
  pages: PageObjectResponse[];
  nextCursor: string | null;
  hasMore: boolean;
  queryId: string;
}


async function getWorkspaceTitle(): Promise<string> {
  const me = await notion.users.me({});
  if (me.type === "bot") {
    return me.bot.workspace_name ?? "Workspace";
  }
  return "Workspace";
}



function getPageTitle(page: PageObjectResponse): string {
  for (const prop of Object.values(page.properties)) {
    if (prop.type === "title") {
      return prop.title.map((t) => t.plain_text).join("") || "Untitled";
    }
  }
  return "Untitled";
}

function getDatabaseTitle(db: DatabaseObjectResponse): string {
  return db.title.map((t) => t.plain_text).join("") || "Untitled";
}


function getParentId(item: { parent: any }): string | null {
  const p = item.parent;
  if (!p) return null;
  if (p.type === "workspace") return null;
  if (p.type === "page_id") return p.page_id ?? null;
  if (p.type === "database_id") return p.database_id ?? null;
  if (p.type === "data_source_id") return p.data_source_id ?? null; // ← add this
  if (p.type === "block_id") return p.block_id ?? null;
  return null;
}

function getParentType(item: { parent: any }): string | null {
  return item.parent?.type ?? null;
}



async function searchAll(): Promise<(PageObjectResponse | DatabaseObjectResponse)[]> {
  const out: (PageObjectResponse | DatabaseObjectResponse)[] = [];
  const databaseIds = new Set<string>();
  let cursor: string | undefined;
  do {
    const res = await notion.search({
      page_size: 100,
      start_cursor: cursor,
    });
    for (const r of res.results) {
      if (r.object === "page" && "properties" in r) {
        out.push(r);
      } else if (
        r.object === "data_source" &&
        "database_parent" in r &&
        r.database_parent.type === "database_id"
      ) {
        databaseIds.add(r.database_parent.database_id);
      }
    }
    cursor = res.next_cursor ?? undefined;
  } while (cursor);
  for (const databaseId of databaseIds) {
    const database = await notion.databases.retrieve({ database_id: databaseId });
    if (isFullDatabase(database)) out.push(database);
  }
  return out;
}

export async function searchWorkspace(
  query: string,
  startCursor?: string,
): Promise<{ results: WorkspaceSearchResult[]; nextCursor: string | null; hasMore: boolean }> {
  const response = await notion.search({
    query,
    page_size: 100,
    ...(startCursor ? { start_cursor: startCursor } : {}),
  });
  const results: WorkspaceSearchResult[] = [];
  const seenDatabases = new Set<string>();
  for (const item of response.results) {
    if (item.object === "page" && "properties" in item) {
      results.push({
        id: item.id,
        title: getPageTitle(item),
        objectType: "page",
        lastEditedTime: item.last_edited_time,
      });
    } else if (
      item.object === "data_source" &&
      "database_parent" in item &&
      item.database_parent.type === "database_id"
    ) {
      const databaseId = item.database_parent.database_id;
      if (seenDatabases.has(databaseId)) continue;
      seenDatabases.add(databaseId);
      results.push({
        id: databaseId,
        title: item.title.map((part) => part.plain_text).join("") || "Untitled",
        objectType: "database",
        lastEditedTime: item.last_edited_time,
      });
    }
  }
  return { results, nextCursor: response.next_cursor, hasMore: response.has_more };
}

export async function searchDatabase(
  databaseId: string,
  query: string,
  startCursor?: string,
): Promise<{ results: WorkspaceSearchResult[]; nextCursor: string | null; hasMore: boolean }> {
  const sources = await getDatabaseDataSources(databaseId);
  const source = sources[0];
  if (!source) return { results: [], nextCursor: null, hasMore: false };
  const metadata = await notion.dataSources.retrieve({ data_source_id: source.id });
  if (!("properties" in metadata)) return { results: [], nextCursor: null, hasMore: false };
  const titleProperty = Object.entries(metadata.properties)
    .find(([, property]) => property.type === "title")?.[0];
  if (!titleProperty) return { results: [], nextCursor: null, hasMore: false };
  const page = await getDataSourcePage(source.id, startCursor, {
    pageSize: 100,
    filter: { property: titleProperty, title: { contains: query } },
  });
  return {
    results: page.pages.map((item) => ({
      id: item.id,
      title: getPageTitle(item),
      objectType: "page",
      lastEditedTime: item.last_edited_time,
    })),
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  };
}




export async function buildWorkspaceTree(): Promise<ParentNode> {
  const [workspaceTitle, results] = await Promise.all([
    getWorkspaceTitle(),
    searchAll(),
  ]);

  const nodes = new Map<string, PageNode>();
  const parentOf = new Map<string, string | null>();
  const parentTypeOf = new Map<string, string | null>();
  const dsToDb = new Map<string, string>(); // data_source.id -> database.id

  for (const item of results) {
    const isDb = isFullDatabase(item);
    const node: PageNode = {
      id: item.id,
      title: isDb ? getDatabaseTitle(item) : getPageTitle(item as PageObjectResponse),
      parentId: getParentId(item),
      objectType: isDb ? "database" : "page",
    };
    nodes.set(node.id, node);
    parentOf.set(node.id, node.parentId);
    parentTypeOf.set(node.id, getParentType(item));

    if (isDb) {
      const dss = (item as any).data_sources as Array<{ id?: string }> | undefined;
      for (const ds of dss ?? []) {
        if (ds?.id) dsToDb.set(ds.id, item.id);
      }
    }
  }

  // If a database search result didn't include data_sources, fetch them.
  const dbsMissingDs = [...nodes.values()].filter(
    (n) => n.objectType === "database" && ![...dsToDb.values()].includes(n.id)
  );
  await Promise.all(
    dbsMissingDs.map(async (n) => {
      try {
        const dss = await getDatabaseDataSources(n.id);
        for (const ds of dss) dsToDb.set(ds.id, n.id);
      } catch {
        // database may be inaccessible — ignore
      }
    })
  );

  const roots: PageNode[] = [];
  for (const node of nodes.values()) {
    const rawPid = parentOf.get(node.id);
    const pid = rawPid ? (dsToDb.get(rawPid) ?? rawPid) : null;
    const parent = pid ? nodes.get(pid) : undefined;

    if (parent && parent.id !== node.id) {
      (parent.pageNode ??= []).push(node);   // ← rows become children of database
    } else {
      const ptype = parentTypeOf.get(node.id);
      // Optional: hide orphan rows whose database isn't accessible
      if (ptype === "database_id" || ptype === "data_source_id") continue;
      roots.push(node);
    }
  }

  return { workspaceTitle, pageNode: roots };
}
// console.log((await buildWorkspaceTree()).pageNode[0].pageNode);
// console.log((await buildWorkspaceTree()));


export async function getPageBlocks(pageId: string): Promise<BlockObjectResponse[]> {
  const blocks: BlockObjectResponse[] = [];
  for await (const block of iteratePaginatedAPI(notion.blocks.children.list, {
    block_id: pageId,
    page_size: 100,
  })) {
    if (isFullBlock(block)) blocks.push(block);
  }
  return blocks;
}

export interface PageMarkdown {
  id: string;
  markdown: string;
  truncated: boolean;
  unknownBlockIds: string[];
  warnings: Array<{ code: string; message: string }>;
}

export async function getPageMarkdown(pageId: string): Promise<PageMarkdown> {
  try {
    const r = await notion.pages.retrieveMarkdown({
      page_id: pageId,
      markdown_version: "v2",
    });
    return {
      id: r.id,
      markdown: r.markdown,
      truncated: r.truncated ?? false,
      unknownBlockIds: r.unknown_block_ids ?? [],
      warnings: r.warnings ?? [],
    };
  } catch (e) {
    throw new Error(`fetch markdown for page ${pageId}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
// console.log(await getPageMarkdown("36265231-5955-800b-929c-cfb70496f4ff"));

export async function getDataSourceInfo(dataSourceId: string): Promise<DataSourceInfo> {
  const source = await notion.dataSources.retrieve({ data_source_id: dataSourceId });
  if (!("title" in source)) {
    throw new Error(`Notion returned incomplete data source metadata for ${dataSourceId}`);
  }

  return {
    id: source.id,
    title: source.title.map((part) => part.plain_text).join("") || "Untitled data source",
    propertyNames: Object.keys(source.properties),
  };
}

export async function getDatabaseDataSources(databaseId: string): Promise<DataSourceInfo[]> {
  const database = await notion.databases.retrieve({ database_id: databaseId });
  if (!("data_sources" in database)) {
    throw new Error(`Notion returned incomplete database metadata for ${databaseId}`);
  }

  return Promise.all(
    database.data_sources.map((source) => getDataSourceInfo(source.id)),
  );
}

export async function getDataSourcePage(
  dataSourceId: string,
  startCursor?: string,
  options: {
    pageSize?: number;
    filter?: Record<string, unknown>;
    sorts?: Array<Record<string, unknown>>;
  } = {},
): Promise<DataSourcePage> {
  const request = {
    data_source_id: dataSourceId,
    page_size: options.pageSize ?? 25,
    ...(startCursor ? { start_cursor: startCursor } : {}),
    ...(options.filter ? { filter: options.filter } : {}),
    ...(options.sorts ? { sorts: options.sorts } : {}),
  } as Parameters<typeof notion.dataSources.query>[0];
  const response = await notion.dataSources.query(request);

  return {
    pages: response.results.filter(isFullPage),
    nextCursor: response.next_cursor,
    hasMore: response.has_more,
  };
}

export async function getPage(pageId: string): Promise<PageObjectResponse> {
  const page = await notion.pages.retrieve({ page_id: pageId });
  if (!isFullPage(page)) throw new Error(`Notion returned incomplete page ${pageId}`);
  return page;
}

export async function createPageMarkdown(
  parentId: string,
  parentType: "page_id" | "database_id" | "data_source_id",
  markdown: string,
): Promise<{ id: string; url: string }> {
  assertWritable("create a page");
  const firstLine = markdown.trimStart().split("\n", 1)[0] ?? "";
  const title = firstLine.startsWith("# ")
    ? unescapeMarkdown(firstLine.slice(2)).trim()
    : "Untitled";
  const content = firstLine.startsWith("# ")
    ? markdown.trimStart().slice(firstLine.length).trim()
    : markdown.trim();
  let titlePropertyName = "title";
  if (parentType === "data_source_id" || parentType === "database_id") {
    let sourceId: string | undefined = parentType === "data_source_id" ? parentId : undefined;
    if (parentType === "database_id") {
      const database = await notion.databases.retrieve({ database_id: parentId });
      if ("data_sources" in database) sourceId = database.data_sources[0]?.id;
    }
    if (sourceId) {
      const source = await notion.dataSources.retrieve({ data_source_id: sourceId });
      const titleProperty = "properties" in source
        ? Object.entries(source.properties).find(([, property]) => property.type === "title")?.[0]
        : undefined;
      if (titleProperty) titlePropertyName = titleProperty;
    }
  }
  const response = await notion.pages.create({
    parent: parentType === "page_id"
      ? { type: "page_id", page_id: parentId }
      : parentType === "database_id"
        ? { type: "database_id", database_id: parentId }
        : { type: "data_source_id", data_source_id: parentId },
    properties: {
      [titlePropertyName]: { title: [{ type: "text", text: { content: title || "Untitled" } }] },
    },
    ...(content ? { markdown: content, markdown_version: "v2" as const } : {}),
  });
  if (!("url" in response)) throw new Error("Notion created the page without a URL");
  return { id: response.id, url: response.url };
}

export async function updatePageMarkdown(
  pageId: string,
  markdown: string,
  originalMarkdown: string,
): Promise<void> {
  assertWritable("edit a page");
  const normalizedOriginal = normalizeMarkdown(originalMarkdown);
  const normalizedEdited = normalizeMarkdown(markdown);
  if (normalizedOriginal === normalizedEdited) return;
  const updates = safeMarkdownUpdates(normalizedOriginal, normalizedEdited);
  await requestNotion(`/pages/${encodeURIComponent(pageId)}/markdown`, {
    method: "PATCH",
    body: JSON.stringify(updates
      ? {
          markdown_version: "v2",
          type: "update_content",
          update_content: { content_updates: updates },
        }
      : {
          markdown_version: "v2",
          type: "replace_content",
          replace_content: { new_str: normalizedEdited },
        }),
  });
}

export async function archivePage(pageId: string): Promise<void> {
  assertWritable("archive a page");
  await notion.pages.update({ page_id: pageId, archived: true });
}

export async function updatePageProperty(
  pageId: string,
  name: string,
  value: Record<string, unknown>,
): Promise<void> {
  assertWritable("change a page property");
  await requestNotion(`/pages/${encodeURIComponent(pageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ properties: { [name]: value } }),
  });
}

export async function getPageComments(pageId: string): Promise<Comment[]> {
  const records: Array<{
    id: string;
    discussion_id: string;
    created_time: string;
    created_by?: { id?: string };
    rich_text?: Array<{ plain_text?: string }>;
    display_name?: { resolved_name?: string };
  }> = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ block_id: pageId, page_size: "100" });
    if (cursor) query.set("start_cursor", cursor);
    const response = await requestNotion<{
      results: Array<{
        id: string;
        discussion_id: string;
        created_time: string;
        created_by?: { id?: string };
        rich_text?: Array<{ plain_text?: string }>;
        display_name?: { resolved_name?: string };
      }>;
      has_more: boolean;
      next_cursor: string | null;
    }>(`/comments?${query}`);
    records.push(...response.results);
    cursor = response.has_more ? response.next_cursor : null;
  } while (cursor && records.length < 500);
  const names = new Map<string, string>();
  const userIds = [...new Set(records.flatMap((item) =>
    item.display_name?.resolved_name || !item.created_by?.id ? [] : [item.created_by.id],
  ))];
  await Promise.all(userIds.map(async (id) => {
    try {
      const user = await notion.users.retrieve({ user_id: id });
      if ("name" in user && user.name) names.set(id, user.name);
    } catch {
      // Comment text remains useful when Notion does not expose an author's profile.
    }
  }));
  const byThread = new Map<string, Comment[]>();
  const threadOrder: string[] = [];
  for (const item of records.slice(0, 500)) {
    const discussionId = item.discussion_id;
    if (!byThread.has(discussionId)) {
      byThread.set(discussionId, []);
      threadOrder.push(discussionId);
    }
    byThread.get(discussionId)?.push({
      id: item.id,
      discussionId,
      author: item.display_name?.resolved_name ||
        (item.created_by?.id ? names.get(item.created_by.id) : undefined) ||
        "Someone",
      text: item.rich_text?.map((part) => part.plain_text ?? "").join("") ?? "",
      createdTime: item.created_time,
    });
  }
  return threadOrder.flatMap((thread) => byThread.get(thread) ?? []);
}

export async function addPageComment(
  pageId: string,
  text: string,
  discussionId?: string,
): Promise<void> {
  assertWritable("add a comment");
  const content = text.trim();
  if (!content) throw new Error("The comment is empty");
  await requestNotion("/comments", {
    method: "POST",
    body: JSON.stringify({
      rich_text: [{ type: "text", text: { content } }],
      ...(discussionId
        ? { discussion_id: discussionId }
        : { parent: { page_id: pageId } }),
    }),
  });
}

export async function listDatabaseViews(databaseId: string): Promise<NotionView[]> {
  const views: NotionView[] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ database_id: databaseId, page_size: "100" });
    if (cursor) query.set("start_cursor", cursor);
    const response = await requestNotion<{
      results: Array<{ id: string }>;
      has_more: boolean;
      next_cursor: string | null;
    }>(`/views?${query}`);
    for (const item of response.results) {
      const view = await requestNotion<NotionView>(`/views/${encodeURIComponent(item.id)}`);
      if (!["form", "chart", "dashboard"].includes(view.type)) views.push(view);
      if (views.length >= 30) return views;
    }
    cursor = response.has_more ? response.next_cursor : null;
  } while (cursor);
  return views;
}

export async function getFilterableProperties(dataSourceId: string): Promise<FilterPropertyInfo[]> {
  const source = await notion.dataSources.retrieve({ data_source_id: dataSourceId });
  if (!("properties" in source)) return [];
  const properties: FilterPropertyInfo[] = [];
  for (const [name, property] of Object.entries(source.properties)) {
    switch (property.type) {
      case "status":
        properties.push({ name, type: property.type, options: property.status.options.map((option) => option.name) });
        break;
      case "select":
        properties.push({ name, type: property.type, options: property.select.options.map((option) => option.name) });
        break;
      case "multi_select":
        properties.push({ name, type: property.type, options: property.multi_select.options.map((option) => option.name) });
        break;
      case "checkbox":
      case "date":
        properties.push({ name, type: property.type, options: [] });
        break;
    }
  }
  const order: Record<FilterPropertyInfo["type"], number> = {
    status: 0,
    select: 1,
    date: 2,
    checkbox: 3,
    multi_select: 4,
  };
  return properties.sort((a, b) => {
    return order[a.type] - order[b.type] || a.name.localeCompare(b.name);
  });
}

export async function getPropertyOptions(pageId: string, propertyName: string): Promise<string[]> {
  const page = await getPage(pageId);
  let dataSourceId: string | undefined;
  if (page.parent.type === "data_source_id") {
    dataSourceId = page.parent.data_source_id;
  } else if (page.parent.type === "database_id") {
    const database = await notion.databases.retrieve({ database_id: page.parent.database_id });
    if ("data_sources" in database) dataSourceId = database.data_sources[0]?.id;
  }
  if (!dataSourceId) return [];
  const source = await notion.dataSources.retrieve({ data_source_id: dataSourceId });
  if (!("properties" in source)) return [];
  const property = source.properties[propertyName];
  if (!property) return [];
  if (property.type === "status") return property.status.options.map((option) => option.name);
  if (property.type === "select") return property.select.options.map((option) => option.name);
  return [];
}

function normalizeMarkdown(markdown: string): string {
  return markdown.replace(/\r\n/g, "\n").replace(/\n+$/, "");
}

function unescapeMarkdown(text: string): string {
  const special = new Set("\\*~`$[]<>{}|^");
  const output: string[] = [];
  for (let index = 0; index < text.length; index++) {
    if (text[index] === "\\" && index + 1 < text.length && special.has(text[index + 1]!)) index++;
    output.push(text[index]!);
  }
  return output.join("");
}

interface MarkdownHunk {
  oldStart: number;
  oldEnd: number;
  newStart: number;
  newEnd: number;
}

interface MarkdownContentUpdate {
  old_str: string;
  new_str: string;
}

function safeMarkdownUpdates(
  original: string,
  edited: string,
): MarkdownContentUpdate[] | null {
  if (original === edited || !original.trim()) return original === edited ? [] : null;
  const oldLines = original.split("\n");
  const newLines = edited.split("\n");
  if (oldLines.length * newLines.length > 4_000_000) return null;
  const hunks = diffMarkdownHunks(oldLines, newLines);
  if (hunks.length === 0) return null;

  const anchored = anchorMarkdownHunks(hunks, original, oldLines);
  if (anchored) {
    const updates = markdownHunksToUpdates(anchored, oldLines, newLines);
    if (replayMarkdownUpdates(original, updates) === edited) return updates;
  }

  const span: MarkdownHunk[] = [{
    oldStart: hunks[0]!.oldStart,
    oldEnd: hunks[hunks.length - 1]!.oldEnd,
    newStart: hunks[0]!.newStart,
    newEnd: hunks[hunks.length - 1]!.newEnd,
  }];
  const anchoredSpan = anchorMarkdownHunks(span, original, oldLines);
  if (!anchoredSpan) return null;
  const updates = markdownHunksToUpdates(anchoredSpan, oldLines, newLines);
  return replayMarkdownUpdates(original, updates) === edited ? updates : null;
}

function diffMarkdownHunks(oldLines: string[], newLines: string[]): MarkdownHunk[] {
  const oldLength = oldLines.length;
  const newLength = newLines.length;
  const lcs = Array.from({ length: oldLength + 1 }, () => new Int32Array(newLength + 1));
  for (let oldIndex = oldLength - 1; oldIndex >= 0; oldIndex--) {
    for (let newIndex = newLength - 1; newIndex >= 0; newIndex--) {
      if (oldLines[oldIndex] === newLines[newIndex]) {
        lcs[oldIndex]![newIndex] = lcs[oldIndex + 1]![newIndex + 1]! + 1;
      } else if (lcs[oldIndex + 1]![newIndex]! >= lcs[oldIndex]![newIndex + 1]!) {
        lcs[oldIndex]![newIndex] = lcs[oldIndex + 1]![newIndex]!;
      } else {
        lcs[oldIndex]![newIndex] = lcs[oldIndex]![newIndex + 1]!;
      }
    }
  }

  const hunks: MarkdownHunk[] = [];
  let oldIndex = 0;
  let newIndex = 0;
  while (oldIndex < oldLength || newIndex < newLength) {
    if (oldIndex < oldLength && newIndex < newLength &&
        oldLines[oldIndex] === newLines[newIndex] &&
        lcs[oldIndex]![newIndex] === lcs[oldIndex + 1]![newIndex + 1]! + 1) {
      oldIndex++;
      newIndex++;
      continue;
    }
    const hunk: MarkdownHunk = {
      oldStart: oldIndex,
      oldEnd: oldIndex,
      newStart: newIndex,
      newEnd: newIndex,
    };
    while (oldIndex < oldLength || newIndex < newLength) {
      if (oldIndex < oldLength && newIndex < newLength &&
          oldLines[oldIndex] === newLines[newIndex] &&
          lcs[oldIndex]![newIndex] === lcs[oldIndex + 1]![newIndex + 1]! + 1) break;
      if (newIndex >= newLength) oldIndex++;
      else if (oldIndex >= oldLength) newIndex++;
      else if (lcs[oldIndex + 1]![newIndex]! >= lcs[oldIndex]![newIndex + 1]!) oldIndex++;
      else newIndex++;
    }
    hunk.oldEnd = oldIndex;
    hunk.newEnd = newIndex;
    hunks.push(hunk);
  }
  return hunks;
}

function anchorMarkdownHunks(
  hunks: MarkdownHunk[],
  original: string,
  oldLines: string[],
): MarkdownHunk[] | null {
  const anchored = hunks.map((hunk) => ({ ...hunk }));
  for (let index = 0; index < anchored.length;) {
    const hunk = anchored[index]!;
    const oldText = oldLines.slice(hunk.oldStart, hunk.oldEnd).join("\n");
    if (hunk.oldEnd > hunk.oldStart && hunk.newEnd > hunk.newStart &&
        oldText.trim() && countOccurrences(original, oldText) === 1) {
      index++;
      continue;
    }
    const floor = index > 0 ? anchored[index - 1]!.oldEnd : 0;
    const ceiling = index < anchored.length - 1 ? anchored[index + 1]!.oldStart : oldLines.length;
    const roomUp = hunk.oldStart - floor;
    const roomDown = ceiling - hunk.oldEnd;
    if (roomUp > 0 && roomUp >= roomDown) {
      hunk.oldStart--;
      hunk.newStart--;
    } else if (roomDown > 0) {
      hunk.oldEnd++;
      hunk.newEnd++;
    } else if (index > 0) {
      anchored[index - 1]!.oldEnd = hunk.oldEnd;
      anchored[index - 1]!.newEnd = hunk.newEnd;
      anchored.splice(index, 1);
      index--;
    } else if (index < anchored.length - 1) {
      anchored[index + 1]!.oldStart = hunk.oldStart;
      anchored[index + 1]!.newStart = hunk.newStart;
      anchored.splice(index, 1);
    } else {
      return null;
    }
  }
  if (anchored.length === 1 && anchored[0]!.oldStart === 0 &&
      anchored[0]!.oldEnd === oldLines.length) return null;
  return anchored;
}

function markdownHunksToUpdates(
  hunks: MarkdownHunk[],
  oldLines: string[],
  newLines: string[],
): MarkdownContentUpdate[] {
  return hunks.map((hunk) => ({
    old_str: oldLines.slice(hunk.oldStart, hunk.oldEnd).join("\n"),
    new_str: newLines.slice(hunk.newStart, hunk.newEnd).join("\n"),
  }));
}

function replayMarkdownUpdates(original: string, updates: MarkdownContentUpdate[]): string | null {
  let result = original;
  for (const update of updates) {
    if (!update.old_str.trim() || countOccurrences(result, update.old_str) !== 1) return null;
    result = result.replace(update.old_str, update.new_str);
  }
  return result;
}

function countOccurrences(text: string, fragment: string): number {
  let count = 0;
  let offset = 0;
  while (offset <= text.length - fragment.length) {
    const found = text.indexOf(fragment, offset);
    if (found < 0) break;
    count++;
    offset = found + 1;
  }
  return count;
}

export async function queryDatabaseView(
  viewId: string,
  queryId?: string,
  cursor?: string,
): Promise<ViewPage> {
  const pageSize = 25;
  const response = queryId
    ? await requestNotion<{
        id: string;
        results: Array<{ id: string }>;
        has_more: boolean;
        next_cursor: string | null;
      }>(`/views/${encodeURIComponent(viewId)}/queries/${encodeURIComponent(queryId)}?${new URLSearchParams({
        start_cursor: cursor ?? "",
        page_size: String(pageSize),
      })}`)
    : await requestNotion<{
        id: string;
        results: Array<{ id: string }>;
        has_more: boolean;
        next_cursor: string | null;
      }>(`/views/${encodeURIComponent(viewId)}/queries`, {
        method: "POST",
        body: JSON.stringify({ page_size: pageSize }),
      });
  const pages = await Promise.all(response.results.map((item) => getPage(item.id).catch(() => null)));
  return {
    pages: pages.filter((page): page is PageObjectResponse => page !== null),
    nextCursor: response.next_cursor,
    hasMore: response.has_more,
    queryId: response.id || queryId || "",
  };
}

export async function getAllPageBlocks(pageId: string): Promise<BlockObjectResponse[]> {
  const blocks: BlockObjectResponse[] = [];
  for await (const block of iteratePaginatedAPI(notion.blocks.children.list, {
    block_id: pageId,
    page_size: 100,
  })) {
    if (isFullBlock(block)) {
      blocks.push(block);
      if (block.has_children) blocks.push(...await getAllPageBlocks(block.id));
    }
  }
  return blocks;
}

export async function setTodoChecked(blockId: string, checked: boolean): Promise<void> {
  assertWritable("change a to-do");
  await notion.blocks.update({
    block_id: blockId,
    to_do: { checked },
  });
}
