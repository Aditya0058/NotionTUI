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

const notion = new Client({
  auth: process.env.NOTION_API_KEY,
  notionVersion: "2026-03-11",
});


export type ObjectType = "page" | "database";

export interface PageNode {
  title: string;
  id: string;
  parentId: string | null;
  objectType: ObjectType;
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
  let cursor: string | undefined;
  do {
    const res = await notion.search({
      page_size: 100,
      start_cursor: cursor,
    });
    for (const r of res.results) {
      if (isFullPage(r) || isFullDatabase(r)) out.push(r);
    }
    cursor = res.next_cursor ?? undefined;
  } while (cursor);
  return out;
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
): Promise<DataSourcePage> {
  const response = await notion.dataSources.query({
    data_source_id: dataSourceId,
    page_size: 25,
    ...(startCursor ? { start_cursor: startCursor } : {}),
  });

  return {
    pages: response.results.filter(isFullPage),
    nextCursor: response.next_cursor,
    hasMore: response.has_more,
  };
}
