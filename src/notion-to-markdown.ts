import { NodeHtmlMarkdown } from "node-html-markdown";


export function convertNotionTags(input: string): string {
  let md = input;

  md = md.replace(
    /<callout(?:\s+([^>]*))?>([\s\S]*?)<\/callout>/g,
    (_, attrs = "", body: string) => {
      const icon = /icon="([^"]*)"/.exec(attrs)?.[1] ?? "📌";
      const lines = body.trim().split("\n");
      if (lines.length === 1 && lines[0] === "") return `> ${icon}`;
      return lines
        .map((l, i) => (i === 0 ? `> ${icon} ${l}` : `> ${l}`))
        .join("\n");
    }
  );

  md = md.replace(
    /<toggle(?:\s+([^>]*))?>([\s\S]*?)<\/toggle>/g,
    (_, _attrs = "", body: string) => {
      const lines = body.trim().split("\n");
      const title = lines[0].trim();
      const rest = lines.slice(1).join("\n").trim();
      if (!rest) return `▸ ${title}`;
      return `▸ ${title}\n${rest.split("\n").map((l) => `  ${l}`).join("\n")}`;
    }
  );

  md = md.replace(
    /<mention(?:\s+([^>]*))?>([\s\S]*?)<\/mention>/g,
    (_, attrs = "", body) => {
      const url = /url="([^"]*)"/.exec(attrs)?.[1];
      const label = body.trim();
      return url ? `[${label}](${url})` : label;
    }
  );

  md = md.replace(/<mention-([a-z]+)([^>]*)\/>/g, (_, _type, attrs = "") => {
    const url = /url="([^"]*)"/.exec(attrs)?.[1];
    const label = /title="([^"]*)"/.exec(attrs)?.[1] ?? _type;
    return url ? `[${label}](${url})` : `@${label}`;
  });

  md = md.replace(/<date(?:\s+([^>]*))?\/>/g, (_, attrs = "") => {
    const start = /start="([^"]*)"/.exec(attrs)?.[1] ?? "";
    return `🗓 ${start}`;
  });

  md = md.replace(
    /<page(?:\s+([^>]*))?>([\s\S]*?)<\/page>/g,
    (_, attrs = "", body) => {
      const url = /url="([^"]*)"/.exec(attrs)?.[1];
      const title = body.trim();
      return url ? `📄 [${title}](${url})` : `📄 ${title}`;
    }
  );
  md = md.replace(
    /<database(?:\s+([^>]*))?>([\s\S]*?)<\/database>/g,
    (_, attrs = "", body) => {
      const url = /url="([^"]*)"/.exec(attrs)?.[1];
      const title = body.trim();
      return url ? `🗄 [${title}](${url})` : `🗄 ${title}`;
    }
  );

  md = md.replace(
    /<todo(?:\s+([^>]*))?>([\s\S]*?)<\/todo>/g,
    (_, attrs = "", body) => {
      const checked = /checked="true"/.test(attrs);
      return `- [${checked ? "x" : " "}] ${body.trim()}`;
    }
  );

  md = md.replace(/<\/?columns?[^>]*>/g, "");

  md = md.replace(/<\/?synced_block[^>]*>/g, "");

  md = md.replace(
    /<unknown(?:\s+([^>]*))?>([\s\S]*?)<\/unknown>/g,
    () => "! (unknown block)"
  );


  return md;
}


const nhm = new NodeHtmlMarkdown({
  bulletMarker: "-",
  codeBlockStyle: "fenced",
});

const HTML_BLOCK_TAGS = new Set([
  "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "div", "blockquote", "pre", "table", "thead", "tbody",
  "tr", "th", "td",
]);
const VOID_TAGS = new Set(["br", "hr", "img", "input", "p"]);

function htmlBlockStart(line: string): string | null {
  const m = /^<([a-z][a-z0-9]*)[\s>/]/i.exec(line.trimStart());
  if (!m) return null;
  const name = m[1].toLowerCase();
  // p is void when self-closing: <p />
  if (name === "p" && !/^<p[\s>]/i.test(line.trimStart())) return null;
  return HTML_BLOCK_TAGS.has(name) ? name : null;
}

function depthDelta(line: string): number {
  let delta = 0;
  const tokens = line.match(/<\/?[a-z][a-z0-9]*\b[^>]*\/?>/gi) ?? [];
  for (const t of tokens) {
    const closing = t.startsWith("</");
    const selfClosing = t.endsWith("/>");
    const name = /<\/?([a-z][a-z0-9]*)/i.exec(t)?.[1]?.toLowerCase() ?? "";
    if (selfClosing || VOID_TAGS.has(name)) continue;
    delta += closing ? -1 : 1;
  }
  return delta;
}

function inlineHtmlToMd(line: string): string {
  return line
    .replace(/<b>([\s\S]*?)<\/b>/gi, "**$1**")
    .replace(/<strong>([\s\S]*?)<\/strong>/gi, "**$1**")
    .replace(/<i>([\s\S]*?)<\/i>/gi, "*$1*")
    .replace(/<em>([\s\S]*?)<\/em>/gi, "*$1*")
    .replace(/<code>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<a\s+[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)")
    .replace(/<img\s+[^>]*src="([^"]*)"[^>]*alt="([^"]*)"[^>]*\/?>/gi, "![$2]($1)")
    .replace(/<img\s+[^>]*alt="([^"]*)"[^>]*src="([^"]*)"[^>]*\/?>/gi, "![$1]($2)")
    .replace(/<br\s*\/?>/gi, "  \n");
}

export function convertHtmlBlocks(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];
  let buffer: string[] = [];
  let depth = 0;

  const flush = () => {
    if (buffer.length === 0) return;
    const html = buffer.join("\n").trim();
    out.push(nhm.translate(html).trim());
    buffer = [];
    depth = 0;
  };

  for (const line of lines) {
    if (buffer.length === 0) {
      const tag = htmlBlockStart(line);
      if (tag) {
        buffer.push(line);
        depth = depthDelta(line);
        if (depth <= 0) flush(); // single-line block: <h2>x</h2>
      } else {
        out.push(inlineHtmlToMd(line));
      }
    } else {
      buffer.push(line);
      depth += depthDelta(line);
      if (depth <= 0) flush();
    }
  }
  flush();
  return out.join("\n");
}

export function toGfm(input: string): string {
  let md = convertNotionTags(input);
  md = convertHtmlBlocks(md);
  // collapse excessive blank lines (Notion <p /> leaves spares)
  md = md.replace(/\n{3,}/g, "\n\n").trim();
  return md;
}