import {
  Client,
  isFullBlock,
  isFullPage,
  iteratePaginatedAPI,
  type PageObjectResponse,
  type BlockObjectResponse,
} from "@notionhq/client";
import dotenv from "dotenv";

dotenv.config();

const notion = new Client({
  auth: process.env.NOTION_API_KEY,
  notionVersion: "2026-03-11",
});


export interface PageNode {
  title: string;
  id: string;
  parentId: string;
  kind: "page" | "database";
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


async function getTopLevelPages(): Promise<PageObjectResponse[]> {
  const topLevelPages: PageObjectResponse[] = [];
  let cursor: string | undefined;

  do {
    const response = await notion.search({
      filter: { property: "object", value: "page" },
      start_cursor: cursor,
      page_size: 100,
    });

    for (const result of response.results) {
      if (isFullPage(result) && result.parent.type === "workspace") {
        topLevelPages.push(result);
      }
    }

    cursor = response.next_cursor ?? undefined;
  } while (cursor);

  return topLevelPages;
}

async function getTopLevelDatabases(): Promise<PageNode[]> {
  const databaseIds = new Set<string>();
  let cursor: string | undefined;

  do {
    const response = await notion.search({
      filter: { property: "object", value: "data_source" },
      start_cursor: cursor,
      page_size: 100,
    });

    for (const result of response.results) {
      if ("database_parent" in result && "database_id" in result.database_parent) {
        databaseIds.add(result.database_parent.database_id);
      }
    }

    cursor = response.next_cursor ?? undefined;
  } while (cursor);

  const databases = await Promise.all(
    [...databaseIds].map((id) => notion.databases.retrieve({ database_id: id })),
  );
  return databases.flatMap((database) => {
    if (!("title" in database) || database.parent.type !== "workspace") return [];
    return [{
      id: database.id,
      title: database.title.map((part) => part.plain_text).join("") || "Untitled database",
      parentId: "workspace",
      kind: "database" as const,
    }];
  });
}

function getPageTitle(page: PageObjectResponse): string {
  for (const prop of Object.values(page.properties)) {
    if (prop.type === "title") {
      return prop.title.map((t) => t.plain_text).join("") || "Untitled";
    }
  }
  return "Untitled";
}


/**
 * Fetches all direct child pages under `parentId`.
 * Each returned PageNode has its own nested `pageNode` recursively
 * when that child page contains more child pages.
 */
async function getChildPages(parentId: string): Promise<PageNode[]> {
  return getChildPagesSeen(parentId, new Set([parentId]));
}

async function getChildPagesSeen(parentId: string, seen: Set<string>): Promise<PageNode[]> {
  const childPages: PageNode[] = [];

  for await (const block of iteratePaginatedAPI(notion.blocks.children.list, {
    block_id: parentId,
    page_size: 100,
  })) {
    if (!isFullBlock(block)) continue;

    if (block.type === "child_page") {
      const node: PageNode = {
        id: block.id,
        title: block.child_page.title,
        parentId,
        kind: "page",
      };

      if (block.has_children && !seen.has(block.id)) {
        const nextSeen = new Set(seen);
        nextSeen.add(block.id);
        node.pageNode = await getChildPagesSeen(block.id, nextSeen);
      }

      childPages.push(node);
    } else if (block.type === "child_database") {
      childPages.push({
        id: block.id,
        title: block.child_database.title || "Untitled database",
        parentId,
        kind: "database",
      });
    }
  }

  return childPages;
}


export async function buildWorkspaceTree(): Promise<ParentNode> {
  const [workspaceTitle, topLevelPages, topLevelDatabases] = await Promise.all([
    getWorkspaceTitle(),
    getTopLevelPages(),
    getTopLevelDatabases(),
  ]);

  const pageNode: PageNode[] = await Promise.all(
    topLevelPages.map(async (page) => {
      const node: PageNode = {
        id: page.id,
        title: getPageTitle(page),
        parentId: "workspace",
        kind: "page",
      };

      const children = await getChildPages(page.id);
      if (children.length > 0) {
        node.pageNode = children;
      }

      return node;
    })
  );

  return { workspaceTitle, pageNode: [...pageNode, ...topLevelDatabases] };
}


// console.log((await buildWorkspaceTree()).pageNode[0].pageNode);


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
