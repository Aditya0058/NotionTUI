import  { Client, isFullBlock , isFullPage, type PageObjectResponse} from "@notionhq/client";
import type { BlockObjectResponse, PartialBlockObjectResponse } from "@notionhq/client/build/src/api-endpoints";
import dotenv, { config } from "dotenv";

dotenv.config();

type NotionBlock = BlockObjectResponse | PartialBlockObjectResponse;


const notion = new Client({
    auth: process.env.NOTION_API_KEY,
    notionVersion: "2026-12-01"
});
const workspace = new Client({})

const NOTION_VERSION = "2026-12-01";

const headers = {
    Authorization: `Bearer ${process.env.NOTION_API_KEY}`,
    "Content-Type": "application/json",
    "Notion-Version": NOTION_VERSION,
}

// imp notion functions below

export interface PageNode {
  title: string;
  id: string;
  parentId: string;
  pageNode?: PageNode[];
}

export interface ParentNode {
  workspaceTitle: string;
  pageNode: PageNode[];
}



async function getTopLevelPages(): Promise<PageObjectResponse[]> {
  const topLevelPages: PageObjectResponse[] = [];
  let cursor: string | undefined = undefined;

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
// const response = await getTopLevelPages();
// console.log(response[0]);

// getting page title

function getPageTitle(page: PageObjectResponse): string {
  for (const prop of Object.values(page.properties)) {
    if (prop.type === "title") {
      return prop.title.map((t) => t.plain_text).join("");
    }
  }
  return "Untitled";
}

// const response = await getTopLevelPages();
// console.log(getPageTitle(response[0]));