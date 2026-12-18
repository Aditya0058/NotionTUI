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
// All Notion Functions


// 0. Get Config

interface Config {
    apiKey: string; 
    parentPageId: string;
}
export async function getConfig(): Promise<Config>{
    const apiKey = process.env.NOTION_API_KEY;
    const RED = "\x1b[31m";
    const RESET = "\x1b[0m";
 
    if(!apiKey){
        console.error(`${RED}Error: NOTION_API_KEY environment variable not set${RESET}`);
        process.exit(1);
    }
    
    const parentPageId = process.env.NOTION_PARENT_PAGE_ID;
    if (!parentPageId){
        console.error(`${RED}Error: NOTION_PAGE_ID environment variable not set${RESET}`);
        process.exit(1);
    }

    return{
        apiKey,
        parentPageId
    };
   
} 

/**  returns array of every block's type for particular page or block */
export async function getEveryBlockType(pageOrBlock_id:string){
    const blocks = (await getBlocks(pageOrBlock_id)).results;
    const blockTypesArray:string[] = [];
    blocks.forEach((elements, index) => {
        if(!isFullBlock(elements)) return;
        blockTypesArray.push(elements.type);
    })
    return blockTypesArray;
}

// console.log(await getEveryBlockType("35a65231-5955-8070-a569-c24fa7043f3b"));


// Rerieves all block under a given page parentgit 
/**  Retrieve all blocks under a given page parent. */
export async function getBlocks(block_id:string){
    const blocks = await notion.blocks.children.list({
        block_id: block_id
    })    
    return blocks;
}    

// console.log( await getBlocks("35a65231-5955-8070-a569-c24fa7043f3b"));


/** Parses Paragraph block into proper object */

export async function parseParagraph(block: NotionBlock){
    if(!isFullBlock(block)){
        return;
    }
    if(block.type !== "paragraph") return;
    interface parsedBlockInterface {
        id: string,
        type: string,
        // textContent: string
    }
    const parsedBlock:parsedBlockInterface = {
        id: block.id,
        type: block.type,
        // textContent: block.paragraph.rich_text
    }
    console.log(block.paragraph);



}
async function getParaBlock(page_id:string){
    const paraBlock = (await getBlocks(page_id)).results[10];
    if(!isFullBlock(paraBlock)){
        return;
    }
    console.log(await parseParagraph(paraBlock));

}

// getParaBlock("35a65231-5955-8070-a569-c24fa7043f3b");



/** Extracts text content from any block type */
export async function getBlockContent(block :NotionBlock){
    if (!isFullBlock(block)){
        return "(empty)";
    } 
    const blockType = block.type;

    if(blockType === 'divider'){
        return "───────────";
    } 
    const blockData = (block as Record<string, any>)[blockType];
    const richText = blockData?.rich_text;
    
    if (Array.isArray(richText) && richText.length > 0) {
        return richText[0]?.plain_text ?? "(empty)"; 
    }
    return "(empty)";
}
// async function callingGetBlockContent(){
//     const blocks = (await getBlocks("35a65231-5955-8070-a569-c24fa7043f3b")).results;
//     return await getBlockContent(blocks[0]);

// }
async function callingGetBlockContent(pageId: string) {
    const response = await notion.blocks.children.list({ block_id: pageId });

    for (const block of response.results) {
        const text = getBlockContent(block);
        console.log(text);
    }
}
// console.log(await callingGetBlockContent("35a65231-5955-8070-a569-c24fa7043f3b"));

// Retrive Block Object
export async function retrieveBlock(block_id: string){  
    if(!block_id.trim()) throw new Error ("Block Id cannot be empty")
        
        const response = await notion.blocks.retrieve({
            block_id: `${block_id}`
        })
        return response;
    }
    
    // console.log( await retrieveBlock("35a65231-5955-8070-a569-c24fa7043f3b"));
    
    
/** Retreives a page with the specified ID */
export async function getPage(page_id:string){
    const pageContent = await notion.pages.retrieve({
        page_id: page_id 
    })
    return pageContent;
}
// console.log( await getPage("35a65231-5955-8070-a569-c24fa7043f3b"));



// Get page Markdown
// Updated get page Markdown



/**returns object, id, markdown of entire page */
export async function getPageMarkdown(pageId:string): Promise<string>{
    const response = await fetch(`https://api.notion.com/v1/pages/${pageId}/markdown?markdown_version=v2`, {headers},);

    if(!response.ok){
        throw new Error(`Notion read failed: ${await response.text()}`);
    }

    const data = await response.json();

    return data.markdown ?? data.results?.mardown ?? "";
}

// console.log(await getPageMarkdown("35a65231-5955-8070-a569-c24fa7043f3b"));


// Update Page Markdown
/**updates page in notion using notion flavoured markdown */
export async function updatepageMarkdown(
    pageId:string, 
    markdown: string,
): Promise<void> {
    const response = await fetch(
        `https://api.notion.com/v1/pages/${pageId}/markdown`,
        {
            method: "PATCH",
            headers,
            body: JSON.stringify({
                markdown_version: 'v2',
                type: "replace_content",
                replace_content: {
                    new_str: markdown,
                },
            }),
        },
    ); 

    if(!response.ok) {
        throw new Error(`Notion update failed: ${await response.text}`);
    }

}

// 1. Create Page function
  
export async function createPage(title: string, markdown: string){
    if(!title.trim()) throw new Error("Title cannot be empty");
    if(!markdown.trim()) throw new Error("Content cannot be empty");

    const page = await notion.pages.create({
        icon: { type: "emoji", emoji: "⌨"},
        properties: {
            title: {title: [{ type: "text", text: { content: title}}]},
        },    
        markdown, 
        markdown_version: "v2", 
    } as any);    

    return "url" in page ? page.url :null;

}    

// 3. List all Block Children

export async function retrieveBlockChildren(block_id: string){
    if(!block_id.trim()) throw new Error ("Block Id cannot be empty") 
    
    const response = await notion.blocks.children.list({
        block_id: block_id,
        start_cursor: undefined,
        page_size: 100
    })
    return response.results;
}

// console.log(await retrieveBlockChildren("35a65231-5955-8070-a569-c24fa7043f3b"))



// 4. List all child pages from the block
 
export async function listBlockChildPages(parentPageId: string){
    interface Pages {
        page_id: string,
        page_title: string
    }
    const pages: Pages[] = [];

    const response = await notion.blocks.children.list({
        block_id: parentPageId,
        start_cursor: undefined,
        page_size: 100,
    })
    const resultArray = response.results;
    for(const block of resultArray){
        if(!isFullBlock(block)) continue;
        if(block.type === "child_page"){
            pages.push({
                page_id: block.id,
                page_title: block.child_page.title
            }); 
        }
    }    

    return pages;
}


// const temp = await listBlockChildPages("35a65231-5955-8070-a569-c24fa7043f3b");
// const temp = await listBlockChildPages("94965231-5955-81f2-81cc-0003616b8e3a");
// console.log(temp);



// gets recursive pages withing workspace

interface NotionPage {
    page_id: string;
    page_title: string;
    children: NotionPage[];
}

function getPageTitle(page: any): string {
    for (const property of Object.values(page.properties) as any[]) {
        if (property.type === "title") {
            return property.title
                .map((item: any) => item.plain_text)
                .join("");
        }
    }

    return "Untitled";
}


/** gets every page in wrokspace recursive method */
export async function getWorkspacePages(): Promise<NotionPage[]> {
    const allPages: any[] = [];
    let cursor: string | undefined = undefined;

    // 1. Fetch every accessible page using pagination
    do {
        const response = await notion.search({
            filter: {
                property: "object",
                value: "page",
            },
            page_size: 100,
            start_cursor: cursor,
        });

        allPages.push(...response.results);
        cursor = response.next_cursor ?? undefined;

    } while (cursor);

    // 2. Create page objects
    const pageMap = new Map<string, NotionPage>();

    for (const page of allPages) {
        pageMap.set(page.id, {
            page_id: page.id,
            page_title: getPageTitle(page),
            children: [],
        });
    }

    // 3. Build parent-child relationships
    const roots: NotionPage[] = [];

    for (const page of allPages) {
        const currentPage = pageMap.get(page.id)!;

        if (page.parent.type === "page_id") {
            const parent = pageMap.get(page.parent.page_id);

            if (parent) {
                parent.children.push(currentPage);
            }
        } else if (page.parent.type === "workspace") {
            roots.push(currentPage);
        }
    }

    return roots;
}

// const pages = await getWorkspacePages();
// console.dir(pages, { depth: null });


//// retrieving data source 
// export async function retrieveADataSource(dataSourceId: string){
//     const response = await notion.dataSources.retrieve({
//         data_source_id: dataSourceId
//     })
//     return response;
// }

// console.log(await retrieveADataSource("35a652315955806f9aa4cfdc1dbe61cd"));


// fetching entire workspace

interface PageNode {
  id: string;
  title: string;
  parentId: string | null;
  children: PageNode[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchWorkspaceTree(notion: Client): Promise<PageNode[]> {
  // 1. Search API — paginated
  const pages: PageNode[] = [];
  let cursor: string | undefined;

  do {
    const response = await notion.search({
      filter: { property: "object", value: "page" },
      page_size: 100,
      start_cursor: cursor,
    });

    for (const page of response.results) {
      if (page.object !== "page") continue;
      pages.push({
        id: page.id,
        title: extractTitle(page),
        parentId: (page as any).parent?.page_id ?? null,
        children: [],
      });
    }

    cursor = response.has_more ? response.next_cursor ?? undefined : undefined;
    await sleep(350); // respect ~3 req/sec
  } while (cursor);

  // 2. Recursive block walk to discover nested pages (columns, toggles…)
  //    Run with bounded concurrency to stay inside rate limits.
  const pageMap = new Map(pages.map((p) => [p.id, p]));

  await runWithConcurrency(pages, 3, async (page) => {
    const children = await getChildPages(notion, page.id, new Set([page.id]));
    for (const child of children) {
      if (!pageMap.has(child.id)) {
        pageMap.set(child.id, child);
        page.children.push(child);
      }
    }
  });

  // 3. Build tree: attach every node to its parent (if parent is a page we know)
  const roots: PageNode[] = [];
  for (const node of pageMap.values()) {
    if (node.parentId && pageMap.has(node.parentId)) {
      const parent = pageMap.get(node.parentId)!;
      if (!parent.children.some((c) => c.id === node.id)) {
        parent.children.push(node);
      }
    } else {
      roots.push(node);
    }
  }
  return roots;
}

async function getChildPages(
  notion: Client,
  blockId: string,
  seen: Set<string>
): Promise<PageNode[]> {
  if (seen.has(blockId)) return [];      // cycle guard
  seen.add(blockId);

  const result: PageNode[] = [];
  let cursor: string | undefined;

  do {
    const response = await notion.blocks.children.list({
      block_id: blockId,
      start_cursor: cursor,
      page_size: 100,
    });

    for (const block of response.results) {
      if (!("type" in block)) continue;
      if (block.type === "child_page") {
        result.push({
          id: block.id,
          title: (block as any).child_page.title,
          parentId: blockId,
          children: [],
        });
      }
      if ("has_children" in block && block.has_children) {
        result.push(...(await getChildPages(notion, block.id, seen)));
      }
    }

    cursor = response.has_more ? response.next_cursor ?? undefined : undefined;
  } while (cursor);

  return result;
}

function extractTitle(page: any): string {
  const props = page.properties ?? {};
  for (const key of ["title", "Name", "Title"]) {
    const t = props[key]?.title;
    if (Array.isArray(t) && t[0]?.plain_text) {
      return t[0].plain_text;
    }
  }
  return page.id;
}

// Simple concurrency limiter (use `p-limit` if you prefer a dependency)
async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let i = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      await worker(items[idx]);
      await sleep(350); // throttle to ~3 req/sec per worker
    }
  });
  await Promise.all(runners);
}

// console.log(await fetchWorkspaceTree(notion));