import MarkdownIt from "markdown-it";

const md = new MarkdownIt({
  html: false,
  linkify: false,
  breaks: false,
  typographer: false,
});

export function parseGfm(input: string) {
  return md.parse(input, {});
}

export function renderGfmToHtml(input: string): string {
  return md.render(input);
}

