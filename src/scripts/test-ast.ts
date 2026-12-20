import fs from "node:fs";
import { parseGfm } from "../gfm-parser.js";
import { buildTree, type MdNode } from "../md-ast.js";

const gfm = fs.readFileSync("samples/learning-styles.gfm.md", "utf8");
const tokens = parseGfm(gfm);
const tree = buildTree(tokens);

// Human-readable summary — much easier to eyeball than 500 lines of JSON
function summarize(nodes: MdNode[], depth = 0): void {
  for (const n of nodes) {
    const tag = n.tag ? ` <${n.tag}>` : "";
    const content = n.content ? `  "${n.content.slice(0, 45).replace(/\n/g, "\\n")}"` : "";
    const href = n.attrs.href ? ` href=${n.attrs.href}` : "";
    const info = n.info ? ` lang=${n.info}` : "";
    console.log("  ".repeat(depth) + n.type + tag + info + href + content);
    if (n.children.length) summarize(n.children, depth + 1);
  }
}

summarize(tree);
