export type MarkdownPart =
  | { type: "markdown"; content: string }
  | { type: "database"; id: string; idType: "data_source" | "database"; title: string };

const DATABASE_BLOCK = /<database\b([^>]*)>([\s\S]*?)<\/database>/gi;

export function splitEmbeddedDatabases(markdown: string): MarkdownPart[] {
  const parts: MarkdownPart[] = [];
  let offset = 0;
  let match: RegExpExecArray | null;

  while ((match = DATABASE_BLOCK.exec(markdown)) !== null) {
    if (match.index > offset) {
      parts.push({ type: "markdown", content: markdown.slice(offset, match.index) });
    }

    const attributes = match[1] ?? "";
    const dataSourceUrl = /\bdata-source-url="(?:collection:\/\/)?([^"]+)"/i.exec(attributes)?.[1];
    const databaseUrl = /\burl="([^"]+)"/i.exec(attributes)?.[1];
    const databaseId = dataSourceUrl ?? databaseUrl?.match(/\/p\/([0-9a-f-]+)/i)?.[1];
    const title = (match[2] ?? "").trim() || "Untitled database";

    if (databaseId) {
      parts.push({
        type: "database",
        id: databaseId,
        idType: dataSourceUrl ? "data_source" : "database",
        title,
      });
    } else {
      parts.push({ type: "markdown", content: title });
    }
    offset = match.index + match[0].length;
  }

  if (offset < markdown.length) {
    parts.push({ type: "markdown", content: markdown.slice(offset) });
  }
  return parts;
}
