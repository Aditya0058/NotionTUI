import  { Client, isFullBlock } from "@notionhq/client";
import dotenv from "dotenv";
dotenv.config();

const notion = new Client({auth: process.env.NOTION_API_KEY});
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

// 3. List Child Pages
export async function listCildPages(parentPageId: string){
    const pages: { id: string; title:string}[] = [];
    let cursor:string | undefined = undefined;

    do{
        const response = await notion.blocks.children.list({
            block_id: parentPageId, 
            start_cursor: cursor, 
            page_size: 100,
        });
        
        for(const block of response.results){
            if(!isFullBlock(block)) continue;

            if(block.type === "child_page"){
                pages.push({
                    id:block.id, 
                    title: block.child_page.title,
                });
            }
        }
        cursor = response.has_more ? response.next_cursor ??undefined : undefined;

    
    } while(cursor);

    return pages;
}
