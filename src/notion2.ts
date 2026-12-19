import  { Client, isFullBlock } from "@notionhq/client";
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



async function getTopLevelPages() {
  const topLevelPages = [];
  let cursor: string | undefined = undefined;

  do {
    const response = await notion.search({
      filter: { property: "object", value: "page" },
      start_cursor: cursor,
      page_size: 100, 
    });

    for (const result of response.results) {
      if (result.object === "page" && result.parent.type === "workspace") {
        topLevelPages.push(result);
      }
    }

    cursor = response.next_cursor ?? undefined;
  } while (cursor);

  return topLevelPages;
}

// console.log(await getTopLevelPages());