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
export async function getPageMarkdown(page_id: string){ 
    const pageContent = await notion.pages.retrieveMarkdown({
        page_id: page_id,
    });     
    return pageContent;
}    


// console.log(await getPageMarkdown("35a65231-5955-8070-a569-c24fa7043f3b"));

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
// console.log(temp);
