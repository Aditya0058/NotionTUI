import fs from "node:fs";
import { parseGfm, renderGfmToHtml } from "../gfm-parser.js";

const gfm = fs.readFileSync("samples/learning-styles.gfm.md", "utf8");

console.log(JSON.stringify(parseGfm(gfm), null, 2));

console.log("\n--- HTML ---\n");
console.log(renderGfmToHtml(gfm));