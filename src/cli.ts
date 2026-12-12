import readline from "node:readline/promises"
import { stdin , stdout } from "node:process";
import { createPage, retrieveBlock, listChldPages } from "./notion.js";
import { read } from "node:fs";

// const rl = readline.createInterface({input: stdin, output: stdout});
// const title = (await rl.question("Page title: ")).trim();
// console.log("Content (end with a line containing only 'EOF': ");

// let content = "";
// for await(const line of rl){
//     if(line === "EOF") break;
//     content += line + "\n";
// }
// rl.close();

// try {
//     const url = await createPage(title, content.trim());
//     console.log(`done cretaeed ${url}`);

// }catch(err){
//         console.error("declined", err instanceof Error ? err.message : err);
//         process.exit(1);
// }
    
// const rl = readline.createInterface({input: stdin, output: stdout});
// const pageId = (await rl.question("Page Id/Block Id: ")).trim();

// rl.close()

// try {
//     const blockContent = await retrieveBlock(pageId);
//     console.log(blockContent);
// } catch (err){
//     console.log(err);
// }
    


    
const rl = readline.createInterface({input: stdin, output: stdout});
const pageId = (await rl.question("Page Id/Block Id: ")).trim();

rl.close()

try {
    const pageList = await listChildPages(pageId);  
    console.log(pageList);
} catch (err){
    console.log(err);
}
    


