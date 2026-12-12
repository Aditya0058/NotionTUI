import  { Client, isFullBlock } from "@notionhq/client";
import dotenv, { config } from "dotenv";
import { findPackageJSON } from "node:module";
dotenv.config();

const notion = new Client({
    auth: process.env.NOTION_API_KEY,
    notionVersion: "2026-12-01"
});
const workspace = new Client({})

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


// Pages Related function

// Rerieves all block under a given page parent
export async function getBlock(block_id:string){
    const blocks = notion.blocks.children.list({
        block_id: block_id
    })
    
}

// a. Get Page function





// Get page Markdown
export async function getPageMarkdown(page_id: string){ 
    const pageContent = await notion.pages.retrieveMarkdown({
        page_id: page_id,
    });
    return pageContent
}
// console.log(await getPageMarkdown("43365231-5955-8178-bae9-cd2fb96c8cd3")); 
// {
//   object: 'page_markdown',
//   id: '43365231-5955-8178-bae9-cd2fb96c8cd3',
//   markdown: 'Hi there i am meow<br />and what you are seeing is the content that i have sent from terminal to here<br />meow meow\n' +
//     '\n' +
//     '<page url="https://app.notion.com/p/4346523159558027afa8c33345b29abe">\n' +
//     'ghop hop\n' +
//     '</page>\n' +
//     '\n' +
//     '<p />',
//   truncated: false,
//   unknown_block_ids: [],
//   request_id: '2fc1065f-685a-4c68-8910-d720e2b43114'
// }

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

// 2. Retrive Block Object
export async function retrieveBlock(block_id: string){
    if(!block_id.trim()) throw new Error ("Block Id cannot be empty")
        
        const response = await notion.blocks.retrieve({
            block_id: `${block_id}`
        })
        return response;
    }
    
    // console.log( await retrieveBlock("35a65231-5955-8070-a569-c24fa7043f3b"));


// // 3. List all Block Children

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
// console.log(temp[1]);
