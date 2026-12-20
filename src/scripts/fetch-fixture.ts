import fs from "node:fs";
import { getPageMarkdown } from "../notion2.js";

const md = await getPageMarkdown("3c465231-5955-80bd-955e-d775cf627ff3");
fs.mkdirSync("samples", { recursive: true });
fs.writeFileSync(
  "samples/learning-styles.json",
  JSON.stringify(md, null, 2)   
);
console.log("saved", Object.keys(md));