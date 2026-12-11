import  { Client } from "@notionhq/client";
import dotenv from "dotenv";
dotenv.config();

const notion = new Client({auth: process.env.NOTION_API_KEY});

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

// 2. List Pages function 
export async function retrieveDatasource(pageId: string){
    if(!pageId.trim()) return new Error("Page id required");
    
    const response = await notion.dataSources.retrieve({
        data_source_id: pageId
    })

}

