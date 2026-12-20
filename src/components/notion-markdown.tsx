import React, { useMemo } from "react";
import { Box, Text, useWindowSize } from "ink";
import { marked } from "marked";
import { markedTerminal } from "marked-terminal";
import wrapAnsi from "wrap-ansi";
import stripAnsi from "strip-ansi";
import stringWidth from "string-width";
import { toGfm } from "../notion-to-markdown.js";

export function NotionMarkdown({ markdown }: { markdown: string }) {
  const { columns } = useWindowSize();
  const cols = Math.max(20, columns - 4); // leave room for padding/borders

  const rendered = useMemo(() => {
    const gfm = toGfm(markdown);
    marked.use(
      markedTerminal({
        showSectionPrefix: false,
        reflowText: true,
        width: cols,
      })
    );
    try {
      return (marked.parse(gfm) as string).trimEnd();
    } catch {
      return gfm; // fall back to raw GFM if parsing fails
    }
  }, [markdown, cols]);

  // Pre-wrap every line at `cols` so Ink never has to re-wrap.
  // List items get a hanging indent so continuation lines align.
  const prewrapped = useMemo(() => {
    return rendered
      .split("\n")
      .flatMap((line) => {
        const stripped = stripAnsi(line);
        if (stringWidth(stripped) <= cols) return [line];

        const m = stripped.match(/^(\s*(?:\d+\.|[•*-])\s+)/);
        if (m) {
          const indent = " ".repeat(m[1].length);
          const wrapped = wrapAnsi(line, cols, { hard: false, trim: false });
          const parts = wrapped.split("\n");
          return [parts[0], ...parts.slice(1).map((l) => indent + l.trimStart())];
        }
        return wrapAnsi(line, cols, { hard: false, trim: false }).split("\n");
      })
      .join("\n");
  }, [rendered, cols]);

  return (
    <Box flexDirection="column">
      <Text>{prewrapped}</Text>
    </Box>
  );
}