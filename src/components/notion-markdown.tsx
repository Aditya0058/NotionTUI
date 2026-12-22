import React, { useMemo } from "react";
import { Box, Text, useWindowSize } from "ink";
import { Marked } from "marked";
import { markedTerminal } from "marked-terminal";
import wrapAnsi from "wrap-ansi";
import stripAnsi from "strip-ansi";
import stringWidth from "string-width";
import { toGfm } from "../notion-to-markdown.js";
import { markdownTheme } from "../markdown-theme.js";

export function NotionMarkdown({
  markdown,
  scrollTop = 0,
  viewportHeight,
}: {
  markdown: string;
  scrollTop?: number;
  viewportHeight?: number;
}) {
  const { columns, rows } = useWindowSize();
  const cols = Math.max(20, columns - 4); // leave room for padding/borders

  const rendered = useMemo(() => {
    const gfm = toGfm(markdown);
    const parser = new Marked();
    parser.use(
      markedTerminal({
        showSectionPrefix: false,
        reflowText: true,
        width: cols,
        ...markdownTheme(process.env.NOTION_TUI_THEME),
      })
    );
    try {
      return (parser.parse(gfm) as string).trimEnd();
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

  const visibleLines = prewrapped.split("\n").slice(
    Math.max(0, scrollTop),
    Math.max(0, scrollTop) + (viewportHeight ?? Math.max(1, rows - 10)),
  );

  return (
    <Box flexDirection="column">
      <Text>{visibleLines.join("\n")}</Text>
    </Box>
  );
}