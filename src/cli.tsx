#!/usr/bin/env node

import { render } from "ink";
import React from "react";
import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import "dotenv/config";

interface CliConfig {
  token?: string;
  databaseId?: string;
  databases?: Array<{ id: string; name: string; icon?: string }>;
  readonly?: boolean;
  cacheDir?: string;
  theme?: string;
  keys?: Record<string, string>;
}

const args = process.argv.slice(2);

try {
  await initializeConfig(args);
  const commandIndex = findCommandIndex(args);
  const command = commandIndex < 0 ? undefined : args[commandIndex];
  if (command === "add") {
    await addCommand(args.slice(commandIndex + 1));
  } else if (command === "export") {
    await exportCommand(args.slice(commandIndex + 1));
  } else if (command === "--help" || command === "-h") {
    printHelp();
  } else if (command === "--version" || command === "-V") {
    console.log("notion-tui 1.0.0");
  } else {
    validateToken();
    const { App } = await import("./app.js");
    const { waitUntilExit } = render(<App />, {
      alternateScreen: true,
      incrementalRendering: true,
      maxFps: 30,
    });
    await waitUntilExit();
  }
} catch (cause) {
  console.error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
}

async function initializeConfig(argv: string[]): Promise<void> {
  const explicitConfigPath = option(argv, "--config");
  const configPath = explicitConfigPath ?? join(homedir(), ".config", "notion-tui", "config.yaml");
  let config: CliConfig = {};
  let loadedConfigPath = configPath;
  const candidates = explicitConfigPath
    ? [configPath]
    : [configPath, resolve("config.yaml")];
  for (const candidate of candidates) {
    try {
      config = parseConfig(await readFile(candidate, "utf8"));
      loadedConfigPath = candidate;
      break;
    } catch (cause) {
      if (!isMissingFile(cause)) throw cause;
    }
  }
  process.env.NOTION_API_KEY =
    option(argv, "--token") ??
    process.env.NOTION_TUI_NOTION_TOKEN ??
    process.env.NOTION_API_KEY ??
    config.token ??
    "";
  process.env.NOTION_TUI_DATABASE_ID =
    option(argv, "--database-id") ??
    process.env.NOTION_TUI_DATABASE_ID ??
    config.databaseId ??
    "";
  const configuredDatabases = config.databases ?? [];
  if (configuredDatabases.length > 0 && process.env.NOTION_TUI_DATABASE_ID &&
      !configuredDatabases.some((database) => database.id === process.env.NOTION_TUI_DATABASE_ID)) {
    throw new Error(`default_database "${process.env.NOTION_TUI_DATABASE_ID}" is not listed in databases`);
  }
  process.env.NOTION_TUI_DATABASES ??= JSON.stringify(
    configuredDatabases.length > 0
      ? configuredDatabases
      : process.env.NOTION_TUI_DATABASE_ID
        ? [{ id: process.env.NOTION_TUI_DATABASE_ID, name: "Default Database", icon: "📄" }]
        : [],
  );
  const environmentCacheDir = process.env.NOTION_TUI_CACHE_DIR;
  let configuredCacheDir = environmentCacheDir ?? config.cacheDir;
  if (environmentCacheDir === undefined && configuredCacheDir &&
      configuredCacheDir.toLowerCase() !== "off" &&
      configuredCacheDir !== "~" && !configuredCacheDir.startsWith("~/") &&
      !configuredCacheDir.startsWith("/")) {
    configuredCacheDir = resolve(dirname(resolve(loadedConfigPath)), configuredCacheDir);
  }
  process.env.NOTION_TUI_CACHE_DIR = configuredCacheDir ?? "";
  const theme = (
    option(argv, "--theme") ??
    process.env.NOTION_TUI_THEME ??
    config.theme ??
    "auto"
  ).toLowerCase();
  const themes = ["auto", "dark", "light", "dracula", "tokyo-night", "pink", "ascii", "notty"];
  if (!themes.includes(theme)) {
    throw new Error(`theme "${theme}" is not known (choose one of: ${themes.join(", ")})`);
  }
  process.env.NOTION_TUI_THEME = theme;
  const readonlyFlag = argv.includes("--readonly")
    ? true
    : option(argv, "--readonly") !== undefined
      ? parseBoolean(option(argv, "--readonly"))
      : undefined;
  const readonly = readonlyFlag ??
    (process.env.NOTION_TUI_READONLY !== undefined
      ? parseBoolean(process.env.NOTION_TUI_READONLY)
      : config.readonly ?? false);
  process.env.NOTION_TUI_READONLY = String(readonly);
  process.env.NOTION_TUI_KEYS ??= JSON.stringify(config.keys ?? {});
}

function parseConfig(text: string): CliConfig {
  const scalar = (name: string): string | undefined => {
    const match = new RegExp(`^\\s*${name}:\\s*(.*?)\\s*(?:#.*)?$`, "m").exec(text);
    if (!match?.[1]) return undefined;
    return match[1].replace(/^["']|["']$/g, "").trim();
  };
  const databases = parseDatabases(text);
  const configuredDefault = scalar("default_database") ?? scalar("database_id");
  const databaseId = configuredDefault ?? databases[0]?.id;
  if (databases.some((database) => !database.id || !database.name)) {
    throw new Error("each configured database needs an id and a name");
  }
  if (configuredDefault && databases.length > 0 && !databases.some((database) => database.id === configuredDefault)) {
    throw new Error(`default_database "${configuredDefault}" is not listed in databases`);
  }
  return {
    token: scalar("notion_token"),
    databaseId,
    readonly: scalar("readonly") === undefined ? undefined : parseBoolean(scalar("readonly")),
    cacheDir: /^\s*cache_dir:\s*(?:""|''|)(?:\s*#.*)?$/m.test(text) ? "off" : scalar("cache_dir"),
    theme: scalar("theme"),
    keys: parseKeyOverrides(text),
    databases,
  };
}

function parseDatabases(text: string): Array<{ id: string; name: string; icon?: string }> {
  const lines = text.split(/\r?\n/);
  const header = lines.findIndex((line) => /^\s*databases:\s*(?:#.*)?$/.test(line));
  if (header < 0) return [];
  const databases: Array<{ id: string; name: string; icon?: string }> = [];
  let current: { id: string; name: string; icon?: string } | undefined;
  const save = () => {
    if (current) databases.push(current);
    current = undefined;
  };
  for (const line of lines.slice(header + 1)) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) break;
    const entry = /^\s*-\s*id:\s*(.*?)\s*(?:#.*)?$/.exec(line);
    if (entry) {
      save();
      current = { id: unquote(entry[1] ?? ""), name: "" };
      continue;
    }
    const field = /^\s+([a-z_]+):\s*(.*?)\s*(?:#.*)?$/.exec(line);
    if (!current || !field?.[1]) continue;
    const value = unquote(field[2] ?? "");
    if (field[1] === "id") current.id = value;
    else if (field[1] === "name") current.name = value;
    else if (field[1] === "icon") current.icon = value;
  }
  save();
  return databases;
}

function unquote(value: string): string {
  return value.trim().replace(/^["']|["']$/g, "");
}

function parseKeyOverrides(text: string): Record<string, string> {
  const lines = text.split(/\r?\n/);
  const header = lines.findIndex((line) => /^\s*keys:\s*(?:#.*)?$/.test(line));
  if (header < 0) return {};
  const overrides: Record<string, string> = {};
  for (const line of lines.slice(header + 1)) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) break;
    const match = /^\s+([a-z_]+):\s*(.*?)\s*(?:#.*)?$/.exec(line);
    if (!match?.[1] || !match[2]) continue;
    overrides[match[1]] = match[2].replace(/^["']|["']$/g, "").trim();
  }
  return overrides;
}

function option(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index >= 0) return argv[index + 1];
  const inline = argv.find((arg) => arg.startsWith(`${name}=`));
  return inline?.slice(name.length + 1);
}

function findCommandIndex(argv: string[]): number {
  const valueOptions = new Set(["--config", "--token", "--database-id", "--theme"]);
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index] ?? "";
    if (argument === "--help" || argument === "-h" || argument === "--version" || argument === "-V") {
      return index;
    }
    if (argument.startsWith("-")) {
      if (valueOptions.has(argument)) index++;
      continue;
    }
    return argument === "add" || argument === "export" ? index : -1;
  }
  return -1;
}

function parseBoolean(value: string | undefined): boolean {
  return value === "1" || value?.toLowerCase() === "true" || value?.toLowerCase() === "yes";
}

function validateToken(): void {
  if (!process.env.NOTION_API_KEY) {
    throw new Error("NOTION_API_KEY is required (use --token, NOTION_TUI_NOTION_TOKEN, or config.yaml)");
  }
}

async function addCommand(argv: string[]): Promise<void> {
  validateToken();
  if (process.env.NOTION_TUI_READONLY === "true") {
    throw new Error("read-only mode: nothing was changed in Notion");
  }
  const { createPageMarkdown } = await import("./notion2.js");
  const databaseId = option(argv, "--db") ?? process.env.NOTION_TUI_DATABASE_ID;
  const pageId = option(argv, "--page");
  if (databaseId && pageId) throw new Error("use --db or --page, not both");
  if (!databaseId && !pageId) {
    throw new Error("choose a parent with --db or --page, or configure a default_database");
  }
  const contentArgs = argv.filter((arg, index) =>
    !arg.startsWith("--") &&
    argv[index - 1] !== "--db" &&
    argv[index - 1] !== "--page");
  let text = contentArgs.join(" ");
  if (contentArgs.length === 0 || (contentArgs.length === 1 && contentArgs[0] === "-")) {
    if (process.stdin.isTTY) throw new Error("give text as an argument or pipe it to notiontui add");
    text = await readStdin(1024 * 1024);
  }
  if (!text.trim()) throw new Error("nothing to add: the text is empty");
  const markdown = addMarkdown(text);
  const created = await createPageMarkdown(
    pageId ?? databaseId!,
    pageId ? "page_id" : "database_id",
    markdown,
  );
  console.log(created.url);
}

async function exportCommand(argv: string[]): Promise<void> {
  validateToken();
  const pageId = argv.find((arg, index) => !arg.startsWith("-") && argv[index - 1] !== "--output" && argv[index - 1] !== "-o");
  if (!pageId) throw new Error("usage: notiontui export <page-id> [--output file]");
  const { getPage, getPageMarkdown } = await import("./notion2.js");
  const { toGfm } = await import("./notion-to-markdown.js");
  const [page, content] = await Promise.all([getPage(pageId), getPageMarkdown(pageId)]);
  const markdown = `# ${pageTitle(page)}\n\n${toGfm(content.markdown)}\n`;
  if (content.truncated) console.error("warning: Notion returned only part of the page");
  const output = option(argv, "--output") ?? option(argv, "-o");
  if (output) await writeFile(output, markdown, { mode: 0o644 });
  else process.stdout.write(markdown);
}

function addMarkdown(text: string): string {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  const [first = "", ...rest] = normalized.split("\n");
  const title = first.replace(/^#{1,6}\s+/, "").trim() || "Untitled";
  const content = rest.join("\n").trim();
  return `# ${escapeMarkdown(title)}${content ? `\n\n${content}\n` : "\n"}`;
}

function escapeMarkdown(text: string): string {
  const special = new Set("\\*~`$[]<>{}|^");
  return Array.from(text, (character) => special.has(character) ? `\\${character}` : character).join("");
}

function pageTitle(page: { properties: Record<string, { type: string; title?: Array<{ plain_text: string }> }> }): string {
  for (const property of Object.values(page.properties)) {
    if (property.type === "title") {
      return property.title?.map((part) => part.plain_text).join("") || "Untitled";
    }
  }
  return "Untitled";
}

async function readStdin(limit: number): Promise<string> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > limit) throw new Error("standard input is larger than 1 MB");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function isMissingFile(cause: unknown): boolean {
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT";
}

function printHelp(): void {
  console.log(`Notion TUI

Usage:
  notiontui [--token TOKEN] [--database-id ID] [--readonly] [--theme THEME]
  notiontui add [text] [--db ID | --page ID]
  notiontui export <page-id> [--output FILE]

Commands:
  add       Create a database row or page from Markdown
  export    Print a page as Markdown

Configuration: NOTION_TUI_NOTION_TOKEN or ~/.config/notion-tui/config.yaml
Themes: auto, dark, light, dracula, tokyo-night, pink, ascii, notty
The config file also supports cache_dir and customizable keys.`);
}
