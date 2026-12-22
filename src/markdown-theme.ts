import { styleText } from "node:util";
import type { TerminalRendererOptions } from "marked-terminal";

type Color = "blue" | "cyan" | "green" | "magenta" | "red" | "yellow" | "white";

const palettes: Record<string, { heading: Color; title: Color; link: Color; code: Color }> = {
  dark: { heading: "green", title: "magenta", link: "blue", code: "yellow" },
  light: { heading: "green", title: "magenta", link: "blue", code: "red" },
  dracula: { heading: "cyan", title: "magenta", link: "cyan", code: "yellow" },
  "tokyo-night": { heading: "blue", title: "cyan", link: "cyan", code: "magenta" },
  pink: { heading: "magenta", title: "magenta", link: "red", code: "cyan" },
};

function autoTheme(): "dark" | "light" {
  const background = process.env.COLORFGBG?.split(";").at(-1);
  return background && Number(background) >= 7 ? "light" : "dark";
}

export function markdownTheme(name = "auto"): TerminalRendererOptions {
  const theme = name === "auto" ? autoTheme() : name;
  if (theme === "notty" || theme === "ascii") {
    const plain = (text: string) => text;
    return {
      code: plain,
      blockquote: plain,
      html: plain,
      heading: plain,
      firstHeading: plain,
      hr: plain,
      listitem: plain,
      table: plain,
      paragraph: plain,
      strong: plain,
      em: plain,
      codespan: plain,
      del: plain,
      link: plain,
      href: plain,
      text: plain,
    };
  }
  const palette = palettes[theme] ?? palettes.dark!;
  return {
    heading: (text) => styleText(palette.heading, text),
    firstHeading: (text) => styleText([palette.title, "bold", "underline"], text),
    link: (text) => styleText(palette.link, text),
    href: (text) => styleText([palette.link, "underline"], text),
    code: (text) => styleText(palette.code, text),
    codespan: (text) => styleText(palette.code, text),
  };
}
