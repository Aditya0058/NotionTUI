import  { Client, isFullBlock } from "@notionhq/client";
import dotenv from "dotenv";
dotenv.config();

const notion = new Client({
    auth: process.env.NOTION_API_KEY,
    notionVersion: "2026-12-01"
});
const workspace = new Client({})

// All Notion Functions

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

// console.log(await listBlockChildPages("35a65231-5955-8070-a569-c24fa7043f3b"));
