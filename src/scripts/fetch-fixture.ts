import fs from "node:fs";
import { getPageMarkdown } from "../notion2.js";

const md = await getPageMarkdown("36265231-5955-800b-929c-cfb70496f4ff");
fs.mkdirSync("samples", { recursive: true });
fs.writeFileSync(
  "samples/learning-styles.json",
  JSON.stringify(md, null, 2)   
);
console.log("saved", Object.keys(md));