import fs from "node:fs";
import { toGfm } from "../notion-to-markdown.js";

const raw = JSON.parse(
  fs.readFileSync("samples/learning-styles.json", "utf8")
);
console.log(toGfm(raw.markdown));