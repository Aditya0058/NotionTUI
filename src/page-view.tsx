import React, { useCallback, useEffect, useState } from "react";
import { Box, Text, useApp, useInput, useWindowSize } from "ink";
import type { BlockObjectResponse, PageObjectResponse } from "@notionhq/client";
import { closeSync, mkdtempSync, openSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { spawn } from "node:child_process";
import { platform } from "node:os";
import {
  addPageComment,
  archivePage,
  createPageMarkdown,
  getAllPageBlocks,
  getPage,
  getPageComments,
  getPageMarkdown,
  notion,
  setTodoChecked,
  updatePageMarkdown,
  updatePageProperty,
  getPropertyOptions,
  type Comment,
  type PageMarkdown,
} from "./notion2.js";
import { NotionMarkdown } from "./components/notion-markdown.js";
import { formatPageTitle, formatPropertyValue } from "./database-format.js";
import { isOfflineError, readCache, writeCache } from "./cache.js";
import { translateKey } from "./keymap.js";
import { toGfm } from "./notion-to-markdown.js";

type DetailMode =
  | "view"
  | "edit"
  | "create"
  | "archive"
  | "comments"
  | "comment-input"
  | "links"
  | "todos"
  | "properties"
  | "property-options"
  | "property-input"
  | "find";

interface TodoItem {
  block: BlockObjectResponse;
  text: string;
  checked: boolean;
}

interface Props {
  pageId: string;
  isActive?: boolean;
  readOnly?: boolean;
  onBack?: () => void;
  onCaptureChange?: (capturing: boolean) => void;
  newPageRequest?: number;
  exportRequest?: number;
  onOpenPage?: (id: string) => void;
  onOpenDatabase?: (id: string, title: string) => void;
}

const PROPERTY_ORDER: Record<string, number> = {
  status: 0,
  select: 1,
  date: 2,
  checkbox: 3,
};

export function PageView({
  pageId,
  isActive = true,
  readOnly = false,
  onBack,
  onCaptureChange,
  newPageRequest = 0,
  exportRequest = 0,
  onOpenPage,
  onOpenDatabase,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PageMarkdown | null>(null);
  const [page, setPage] = useState<PageObjectResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<DetailMode>("view");
  const [draft, setDraft] = useState("");
  const [input, setInput] = useState("");
  const [findMatches, setFindMatches] = useState<number[]>([]);
  const [findMatchIndex, setFindMatchIndex] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentIndex, setCommentIndex] = useState(0);
  const [replyTo, setReplyTo] = useState<string | undefined>();
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [todoIndex, setTodoIndex] = useState(0);
  const [links, setLinks] = useState<PageLink[]>([]);
  const [linkIndex, setLinkIndex] = useState(0);
  const [properties, setProperties] = useState<Array<[string, PageObjectResponse["properties"][string]]>>([]);
  const [propertyIndex, setPropertyIndex] = useState(0);
  const [propertyOptions, setPropertyOptions] = useState<string[]>([]);
  const [propertyOptionIndex, setPropertyOptionIndex] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const { rows: terminalRows } = useWindowSize();
  const { suspendTerminal } = useApp();
  const viewportHeight = Math.max(1, terminalRows - 12);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [markdown, currentPage] = await Promise.all([
        getPageMarkdown(pageId),
        getPage(pageId),
      ]);
      setData(markdown);
      setPage(currentPage);
      setOffline(false);
      void Promise.all([
        writeCache(`page:${pageId}:markdown`, markdown),
        writeCache(`page:${pageId}:metadata`, currentPage),
      ]).catch((cause: unknown) => setNotice(`Could not save offline copy: ${errorText(cause)}`));
    } catch (cause) {
      if (!isOfflineError(cause)) {
        setError(errorText(cause));
        return;
      }
      const [cachedMarkdown, cachedPage] = await Promise.all([
        readCache<PageMarkdown>(`page:${pageId}:markdown`),
        readCache<PageObjectResponse>(`page:${pageId}:metadata`),
      ]);
      if (cachedMarkdown && cachedPage) {
        setData(cachedMarkdown.value);
        setPage(cachedPage.value);
        setOffline(true);
      } else {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      setLoading(false);
    }
  }, [pageId]);

  useEffect(() => {
    setMode("view");
    setNotice("");
    void load();
  }, [load]);

  useEffect(() => {
    onCaptureChange?.(mode !== "view");
    return () => onCaptureChange?.(false);
  }, [mode, onCaptureChange]);

  useEffect(() => {
    if (newPageRequest > 0) void createChildPageExternally();
  }, [newPageRequest]);

  useEffect(() => {
    if (exportRequest > 0) void exportPage();
  }, [exportRequest]);

  const runAction = useCallback(async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setNotice("");
    try {
      await action();
      setNotice(success);
      await load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }, [load]);

  useInput((inputKey, key) => {
    if (busy || loading) return;
    if (mode === "view") {
      const translated = translateKey(inputKey, key, "page");
      if (translated.ignored) return;
      inputKey = translated.input;
      key = translated.key;
      if (key.upArrow || inputKey === "k") {
        setScrollTop((value) => Math.max(0, value - 1));
      } else if (key.downArrow || inputKey === "j") {
        setScrollTop((value) => value + 1);
      } else if (key.pageUp || (key.ctrl && inputKey.toLowerCase() === "u")) {
        setScrollTop((value) => Math.max(0, value - viewportHeight));
      } else if (key.pageDown || (key.ctrl && inputKey.toLowerCase() === "d")) {
        setScrollTop((value) => value + viewportHeight);
      } else if (inputKey === "g") {
        setScrollTop(0);
      } else if (inputKey === "G") {
        setScrollTop(Number.MAX_SAFE_INTEGER);
      } else if (inputKey === "n" && findMatches.length > 0) {
        const next = (findMatchIndex + 1) % findMatches.length;
        setFindMatchIndex(next);
        setScrollTop(lineAt(data?.markdown ?? "", findMatches[next] ?? 0));
      } else if (inputKey === "N" && findMatches.length > 0) {
        const previous = (findMatchIndex - 1 + findMatches.length) % findMatches.length;
        setFindMatchIndex(previous);
        setScrollTop(lineAt(data?.markdown ?? "", findMatches[previous] ?? 0));
      } else if (key.escape) {
        return;
      } else if (inputKey === "r") {
        void load();
      } else if (inputKey === "e") {
        if (readOnly) setNotice("Read-only mode: page editing is disabled");
        else void editPageExternally();
      } else if (inputKey === "t") {
        void getAllPageBlocks(pageId).then((blocks) => {
          const found = todoItems(blocks);
          setTodos(found);
          setTodoIndex(0);
          setMode("todos");
        }).catch((cause) => setNotice(errorText(cause)));
      } else if (inputKey === "c") {
        setMode("comments");
        setCommentsLoading(true);
        void getPageComments(pageId)
          .then((items) => setComments(items))
          .catch((cause) => setNotice(errorText(cause)))
          .finally(() => setCommentsLoading(false));
      } else if (inputKey === "p") {
        const values = Object.entries(page?.properties ?? {})
          .filter(([_, property]) => property.type !== "title")
          .sort(([nameA, a], [nameB, b]) =>
            (PROPERTY_ORDER[a.type] ?? 4) - (PROPERTY_ORDER[b.type] ?? 4) ||
            nameA.localeCompare(nameB));
        setProperties(values);
        setPropertyIndex(0);
        setMode("properties");
      } else if (inputKey === "o") {
        const found = extractLinks(data?.markdown ?? "");
        setLinks(found);
        setLinkIndex(0);
        if (found.length === 0) setNotice("No links found on this page");
        else setMode("links");
      } else if (inputKey === "/") {
        setInput("");
        setMode("find");
      } else if (inputKey === "D") {
        if (readOnly) setNotice("Read-only mode: archiving is disabled");
        else setMode("archive");
      } else if (key.ctrl && inputKey.toLowerCase() === "n") {
        if (readOnly) setNotice("Read-only mode: page creation is disabled");
        else void createChildPageExternally();
      }
      return;
    }

    if (mode === "edit" || mode === "create") {
      if (key.escape) {
        setMode("view");
        return;
      }
      if (key.ctrl && inputKey.toLowerCase() === "s") {
        if (mode === "edit") {
          void runAction(() => updatePageMarkdown(pageId, draft, data?.markdown ?? ""), "Page saved");
          setMode("view");
        } else {
          const createdMarkdown = draft.startsWith("# ") ? draft : `# ${draft}`;
          void runAction(
            async () => { await createPageMarkdown(pageId, "page_id", createdMarkdown); },
            "Page created",
          );
          setMode("view");
        }
        return;
      }
      if (key.backspace || key.delete) {
        setDraft((value) => value.slice(0, -1));
      } else if (key.return) {
        setDraft((value) => value + "\n");
      } else if (!key.ctrl && !key.meta && inputKey) {
        setDraft((value) => value + inputKey);
      }
      return;
    }

    if (mode === "archive") {
      if (inputKey.toLowerCase() === "y") {
        setBusy(true);
        void archivePage(pageId)
          .then(() => onBack?.())
          .catch((cause) => setNotice(errorText(cause)))
          .finally(() => setBusy(false));
        setMode("view");
      } else {
        setMode("view");
      }
      return;
    }

    if (mode === "comments") {
      if (key.escape || inputKey === "q") {
        setMode("view");
      } else if (key.upArrow) {
        setCommentIndex((index) => Math.max(0, index - 1));
      } else if (key.downArrow) {
        setCommentIndex((index) => Math.min(comments.length - 1, index + 1));
      } else if (inputKey === "a" || inputKey === "r") {
        if (readOnly) {
          setNotice("Read-only mode: adding comments is disabled");
          return;
        }

        const selected = comments[commentIndex];
        if (inputKey === "r" && !selected) {
          setNotice("Select a comment to reply to");
          return;
        }
        setReplyTo(inputKey === "r" ? selected?.discussionId : undefined);
        setInput("");
        setMode("comment-input");
      }
      return;
    }

    if (mode === "links") {
      if (key.escape) setMode("view");
      else if (key.upArrow) setLinkIndex((index) => Math.max(0, index - 1));
      else if (key.downArrow) setLinkIndex((index) => Math.min(links.length - 1, index + 1));
      else if (key.return) {
        const selected = links[linkIndex];
        if (selected) {
          setMode("view");
          openLink(selected, onOpenPage, onOpenDatabase, setNotice);
        }
      }
      return;
    }

    if (mode === "comment-input") {
      if (key.escape) {
        setMode("comments");
      } else if (key.return) {
        void runAction(async () => {
          await addPageComment(pageId, input, replyTo);
          setCommentsLoading(true);
          try {
            setComments(await getPageComments(pageId));
          } finally {
            setCommentsLoading(false);
          }
        }, "Comment posted");
        setMode("comments");
      } else if (key.backspace || key.delete) {
        setInput((value) => value.slice(0, -1));
      } else if (!key.ctrl && !key.meta) {
        setInput((value) => value + inputKey);
      }
      return;
    }

    if (mode === "todos") {
      if (key.escape) setMode("view");
      else if (key.upArrow) setTodoIndex((index) => Math.max(0, index - 1));
      else if (key.downArrow) setTodoIndex((index) => Math.min(todos.length - 1, index + 1));
      else if (inputKey === " " || key.return) {
        const selected = todos[todoIndex];
        if (selected) {
          if (readOnly) setNotice("Read-only mode: changing to-dos is disabled");
          else void runAction(
            async () => {
              await setTodoChecked(selected.block.id, !selected.checked);
              setTodos(todoItems(await getAllPageBlocks(pageId)));
            },
            "To-do updated",
          );
        }
      }
      return;
    }

    if (mode === "properties") {
      if (key.escape) setMode("view");
      else if (key.upArrow) setPropertyIndex((index) => Math.max(0, index - 1));
      else if (key.downArrow) setPropertyIndex((index) => Math.min(properties.length - 1, index + 1));
      else if (key.return || inputKey === " ") {
        const selected = properties[propertyIndex];
        if (!selected) return;
        if (readOnly) {
          setNotice("Read-only mode: property editing is disabled");
          return;
        }
        const [name, property] = selected;
        if (property.type === "checkbox") {
          void runAction(
            () => updatePageProperty(pageId, name, { checkbox: !property.checkbox }),
            `${name} updated`,
          );
        } else if (property.type === "status" || property.type === "select") {
          void getPropertyOptions(pageId, name)
            .then((options) => {
              setPropertyOptions(property.type === "select" ? ["(none)", ...options] : options);
              setPropertyOptionIndex(0);
              setMode("property-options");
            })
            .catch((cause) => setNotice(errorText(cause)));
        } else if (property.type === "date") {
          setInput(property.date?.start ?? "");
          setMode("property-input");
        }
      }
      return;
    }

    if (mode === "property-options") {
      if (key.escape) setMode("properties");
      else if (key.upArrow) setPropertyOptionIndex((index) => Math.max(0, index - 1));
      else if (key.downArrow) setPropertyOptionIndex((index) => Math.min(propertyOptions.length - 1, index + 1));
      else if (key.return) {
        const selected = properties[propertyIndex];
        const option = propertyOptions[propertyOptionIndex];
        if (!selected || !option) return;
        const [name, property] = selected;
        const update = property.type === "status"
          ? { status: { name: option } }
          : { select: option === "(none)" ? null : { name: option } };
        void runAction(() => updatePageProperty(pageId, name, update), `${name} updated`);
        setMode("properties");
      }
      return;
    }

    if (mode === "property-input") {
      if (key.escape) setMode("properties");
      else if (key.return) {
        const selected = properties[propertyIndex];
        if (!selected) return;
        const [name, property] = selected;
        if (property.type === "date" && input.trim() && !isValidDate(input.trim())) {
          setNotice("Date must use YYYY-MM-DD");
          return;
        }
        const value = property.type === "date"
          ? { date: input.trim() ? { start: input.trim() } : null }
          : { status: input.trim() ? { name: input.trim() } : null };
        void runAction(() => updatePageProperty(pageId, name, value), `${name} updated`);
        setMode("properties");
      } else if (key.backspace || key.delete) {
        setInput((value) => value.slice(0, -1));
      } else if (!key.ctrl && !key.meta) {
        setInput((value) => value + inputKey);
      }
      return;
    }

    if (mode === "find") {
      if (key.escape) setMode("view");
      else if (key.return) {
        const found = findOccurrences(data?.markdown ?? "", input);
        setFindMatches(found);
        setFindMatchIndex(0);
        if (found.length > 0) {
          setScrollTop(lineAt(data?.markdown ?? "", found[0] ?? 0));
        }
        setNotice(found.length ? `${found.length} match${found.length === 1 ? "" : "es"} found` : "No matches");
        setMode("view");
      } else if (key.backspace || key.delete) {
        setInput((value) => value.slice(0, -1));
      } else if (!key.ctrl && !key.meta) {
        setInput((value) => value + inputKey);
      }
    }
  }, { isActive });

  const editPageExternally = async () => {
    if (!data) return;
    setBusy(true);
    try {
      const edited = await runExternalEditor(data.markdown, suspendTerminal);
      if (edited === data.markdown) {
        setNotice("No changes made");
      } else {
        await updatePageMarkdown(pageId, edited, data.markdown);
        setNotice("Page saved");
        await load();
      }
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const createChildPageExternally = async () => {
    if (readOnly) {
      setNotice("Read-only mode: page creation is disabled");
      return;
    }
    setBusy(true);
    try {
      const template = "# \n\n";
      const markdown = await runExternalEditor(template, suspendTerminal);
      if (markdown === template || !markdown.trim()) {
        setNotice("Page creation cancelled");
      } else {
        const created = await createPageMarkdown(pageId, "page_id", markdown);
        setNotice(`Page created: ${created.url}`);
      }
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const exportPage = async () => {
    if (!page || !data) return;
    setBusy(true);
    try {
      const title = formatPageTitle(page);
      const body = toGfm(data.markdown);
      const path = writeExportFile(title, `# ${title}\n\n${body}\n`);
      setNotice(`Exported to ${path}${data.truncated ? " (partial: page was truncated)" : ""}`);
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Box padding={1}><Text>Loading page…</Text></Box>;
  if (error) return <Box flexDirection="column" padding={1}><Text color="red">{error}</Text><Text dimColor>Esc: back · r: retry</Text></Box>;
  if (!data) return <Box padding={1}><Text dimColor>Page unavailable.</Text></Box>;

  const title = page ? formatPageTitle(page) : "Notion page";
  return (
    <Box flexDirection="column" padding={1}>
      {mode === "edit" || mode === "create" ? (
        <>
          <Text bold color="cyan">{mode === "edit" ? "Edit page" : "New page"} · Ctrl+S save · Esc cancel</Text>
          <Text>{draft}<Text inverse> </Text></Text>
          {busy && <Text dimColor>Saving…</Text>}
        </>
      ) : mode === "archive" ? (
        <Box flexDirection="column">
          <Text color="yellow">Archive “{title}”? This moves it to Notion’s trash.</Text>
          <Text>Press y to confirm or any other key to cancel.</Text>
        </Box>
      ) : mode === "comments" || mode === "comment-input" ? (
        <Box flexDirection="column">
          <Text bold color="cyan">Comments · ↑/↓ select · a add · r reply · Esc close</Text>
          {commentsLoading && <Text dimColor>Loading comments…</Text>}
          {comments.map((comment, index) => (
            <Text key={comment.id} color={commentIndex === index ? "yellow" : undefined}>
              {index > 0 && comments[index - 1]?.discussionId === comment.discussionId ? "  ↳ " : ""}
              {commentIndex === index ? "▶ " : "  "}{comment.author} · {comment.createdTime.slice(0, 16).replace("T", " ")}: {comment.text}
            </Text>
          ))}
          {!commentsLoading && comments.length === 0 && <Text dimColor>No open comments. Press a to add one.</Text>}
          {mode === "comment-input" && <Text>{replyTo ? "Reply" : "Comment"}: {input}<Text inverse> </Text> · Enter post · Esc cancel</Text>}
          {notice && <Text color="yellow">{notice}</Text>}
        </Box>
      ) : mode === "links" ? (
        <Box flexDirection="column">
          <Text bold color="cyan">Links · ↑/↓ move · Enter open · Esc close</Text>
          {links.map((link, index) => (
            <Text key={link.url} color={index === linkIndex ? "yellow" : undefined}>
              {index === linkIndex ? "▶ " : "  "}{link.title}
            </Text>
          ))}
        </Box>
      ) : mode === "todos" ? (
        <Box flexDirection="column">
          <Text bold color="cyan">To-dos · ↑/↓ move · Space toggle · Esc close</Text>
          {todos.map((todo, index) => (
            <Text key={todo.block.id} color={todoIndex === index ? "yellow" : undefined}>
              {todoIndex === index ? "▶ " : "  "}[{todo.checked ? "x" : " "}] {todo.text}
            </Text>
          ))}
          {todos.length === 0 && <Text dimColor>No to-dos on this page.</Text>}
        </Box>
      ) : mode === "properties" || mode === "property-input" || mode === "property-options" ? (
        <Box flexDirection="column">
          <Text bold color="cyan">Properties · ↑/↓ move · Enter change · Esc close</Text>
          {properties.map(([name, property], index) => (
            <Text key={name} color={propertyIndex === index ? "yellow" : undefined}>
              {propertyIndex === index ? "▶ " : "  "}{name}: {formatPropertyValue(property)}
            </Text>
          ))}
          {mode === "property-input" && (
            <Text>Value: {input}<Text inverse> </Text> · Enter save · Esc cancel</Text>
          )}
          {mode === "property-options" && propertyOptions.map((option, index) => (
            <Text key={option} color={propertyOptionIndex === index ? "yellow" : undefined}>
              {propertyOptionIndex === index ? "▶ " : "  "}{option}
            </Text>
          ))}
        </Box>
      ) : mode === "find" ? (
        <Text>Find in page: {input}<Text inverse> </Text> · Enter search · Esc cancel</Text>
      ) : (
        <>
          <Box flexDirection="column" marginBottom={1}>
            <Text bold color="cyan">{title}</Text>
            {page && Object.entries(page.properties)
              .filter(([_, property]) => property.type !== "title" && formatPropertyValue(property))
              .map(([name, property]) => (
                <Text key={name} dimColor>{name}: {formatPropertyValue(property)}</Text>
              ))}
          </Box>
          {data.truncated && <Text color="yellow">⚠ Page truncated — content may be incomplete</Text>}
          {offline && <Text color="yellow">Offline · showing the saved copy</Text>}
          {data.warnings.map((warning, index) => (
            <Text key={`${warning.code}:${index}`} color="yellow">{warning.message}</Text>
          ))}
          <NotionMarkdown
            markdown={data.markdown || "Empty page"}
            scrollTop={scrollTop}
            viewportHeight={viewportHeight}
          />
          <Text dimColor>
            e edit · p properties · t to-dos · o links · c comments · / find · D archive · Ctrl+N new page · r reload · Esc back
          </Text>
          {notice && <Text color="yellow">{notice}</Text>}
          {busy && <Text dimColor>Saving…</Text>}
        </>
      )}
    </Box>
  );
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function todoItems(blocks: BlockObjectResponse[]): TodoItem[] {
  return blocks.flatMap((block) => block.type === "to_do"
    ? [{
        block,
        text: block.to_do.rich_text.map((part) => part.plain_text).join(""),
        checked: block.to_do.checked,
      }]
    : []);
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function findOccurrences(text: string, query: string): number[] {
  const needle = query.toLocaleLowerCase();
  if (!needle) return [];
  const source = text.toLocaleLowerCase();
  const matches: number[] = [];
  let offset = 0;
  while (offset <= source.length - needle.length) {
    const index = source.indexOf(needle, offset);
    if (index < 0) break;
    matches.push(index);
    offset = index + needle.length;
  }
  return matches;
}

function lineAt(text: string, offset: number): number {
  return text.slice(0, offset).split("\n").length - 1;
}

async function runExternalEditor(
  markdown: string,
  suspendTerminal: (callback: () => void | Promise<void>) => Promise<void>,
): Promise<string> {
  const directory = mkdtempSync(join(tmpdir(), "notion-tui-"));
  const file = join(directory, "page.md");
  writeFileSync(file, markdown, { mode: 0o600 });
  try {
    const editor = process.env.VISUAL || process.env.EDITOR || "vi";
    const [command, ...arguments_] = editor.trim().split(/\s+/);
    if (!command) throw new Error("VISUAL and EDITOR are empty");
    await suspendTerminal(() => {
      const result = spawnSync(command, [...arguments_, file], { stdio: "inherit" });
      if (result.error) throw result.error;
      if (result.status !== 0) {
        throw new Error(`Editor exited with status ${result.status ?? "unknown"}`);
      }
    });
    return readFileSync(file, "utf8");
  } finally {
    unlinkSync(file);
    rmdirSync(directory);
  }
}

function writeExportFile(title: string, content: string): string {
  const slug = title.toLocaleLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "page";
  for (let attempt = 0; attempt < 1000; attempt++) {
    const name = `${slug}${attempt ? `-${attempt}` : ""}.md`;
    const path = join(process.cwd(), name);
    let descriptor: number;
    try {
      descriptor = openSync(path, "wx", 0o644);
    } catch (cause) {
      if (typeof cause === "object" && cause !== null && "code" in cause && cause.code === "EEXIST") {
        continue;
      }
      throw cause;
    }
    try {
      writeFileSync(descriptor, content);
    } finally {
      closeSync(descriptor);
    }
    return path;
  }
  throw new Error(`No unused export filename for “${title}”`);
}

function propertyValue(property: PageObjectResponse["properties"][string]): string {
  if (property.type === "select") return property.select?.name ?? "";
  if (property.type === "status") return property.status?.name ?? "";
  return formatPropertyValue(property);
}

interface PageLink {
  title: string;
  url: string;
  kind: "page" | "database" | "web";
}

function extractLinks(markdown: string): PageLink[] {
  const found: Array<{ index: number; link: PageLink }> = [];
  const add = (index: number, link: PageLink) => {
    if (!link.url) return;
    link.title = cleanLinkTitle(link.title) || link.url;
    found.push({ index, link });
  };
  let fence: { marker: string; length: number } | null = null;
  let pending: { index: number; link: PageLink } | null = null;
  let offset = 0;
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    const fenceMatch = /^\s*(`{3,}|~{3,})(.*)$/.exec(raw);
    if (fence) {
      const closing = new RegExp(`^\\s*${fence.marker}{${fence.length},}\\s*$`).test(raw);
      if (closing) fence = null;
      offset += raw.length + 1;
      continue;
    }
    if (fenceMatch && (fenceMatch[1]?.[0] !== "`" || !fenceMatch[2]?.includes("`"))) {
      fence = { marker: fenceMatch[1]![0]!, length: fenceMatch[1]!.length };
      offset += raw.length + 1;
      continue;
    }
    const searchable = raw.replace(/(`+)[\s\S]*?\1/g, (code) => " ".repeat(code.length));
    const trimmed = searchable.trim();
    if (pending) {
      if (!trimmed) {
        offset += raw.length + 1;
        continue;
      }
      if (trimmed.startsWith("</")) add(pending.index, pending.link);
      else if (!/^<(?:page|database)(\s[^>]*)?>/.test(trimmed)) {
        const title = trimmed.replace(/<\/[^>]+>.*$/, "");
        add(pending.index, { ...pending.link, title });
      } else add(pending.index, pending.link);
      pending = null;
      if (trimmed.startsWith("</") || !/^<(?:page|database)(\s[^>]*)?>/.test(trimmed)) {
        offset += raw.length + 1;
        continue;
      }
    }
    const block = /^<(page|database)(\s[^>]*)?>(.*)$/.exec(trimmed);
    if (block) {
      const url = linkAttribute(block[2] ?? "", "url");
      const link = classifyPageLink(url, block[1] === "database" ? "database" : undefined);
      if (link) {
        const closing = block[3]?.indexOf("</") ?? -1;
        if (closing >= 0) add(offset + raw.indexOf(block[3] ?? "") + closing, { ...link, title: (block[3] ?? "").slice(0, closing) });
        else if ((block[3] ?? "").trim()) add(offset, { ...link, title: block[3] ?? "" });
        else pending = { index: offset, link };
      }
    }
    const mentionPattern = /<(mention[\w-]*)(\s[^>]*?)?(?:\/>|>(.*?)<\/mention[\w-]*>)/g;
    for (const match of trimmed.matchAll(mentionPattern)) {
      const attributes = match[2] ?? "";
      const link = classifyPageLink(linkAttribute(attributes, "url"),
        /database|data-source/.test(match[1] ?? "") ? "database" : undefined);
      if (!link) continue;
      const label = match[3] ?? linkAttribute(attributes, "title");
      add(offset + (match.index ?? 0), { ...link, title: label });
    }
    const markdownLink = /(!?)\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;
    for (const match of searchable.matchAll(markdownLink)) {
      if (match[1] === "!") continue;
      const link = classifyPageLink(match[3] ?? "");
      if (link) add(offset + (match.index ?? 0), { ...link, title: match[2] ?? "" });
    }
    offset += raw.length + 1;
  }
  if (pending) add(pending.index, pending.link);
  const seen = new Set<string>();
  return found.sort((a, b) => a.index - b.index).flatMap(({ link }) => {
    const id = notionUrlId(link.url);
    const key = id ?? link.url;
    if (seen.has(key)) return [];
    seen.add(key);
    return [link];
  });
}

function linkAttribute(attributes: string, name: string): string {
  return new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes)?.[1] ?? "";
}

function cleanLinkTitle(value: string): string {
  return value
    .replace(/<[^>]+>/g, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_~]/g, "")
    .trim();
}

function classifyPageLink(target: string, kind?: PageLink["kind"]): PageLink | null {
  try {
    const url = new URL(target);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) return null;
    const pageId = notionUrlId(url.toString());
    return {
      title: "",
      url: url.toString(),
      kind: pageId ? (kind === "database" ? "database" : "page") : "web",
    };
  } catch {
    return null;
  }
}

function openLink(
  link: PageLink,
  onOpenPage: Props["onOpenPage"],
  onOpenDatabase: Props["onOpenDatabase"],
  setNotice: (text: string) => void,
): void {
  const id = notionUrlId(link.url);
  if (id) {
    if (link.kind === "database") onOpenDatabase?.(id, link.title);
    else onOpenPage?.(id);
  } else {
    void openExternalLink(link.url)
      .then(() => setNotice(`Opened ${link.url}`))
      .catch((cause: unknown) => setNotice(errorText(cause)));
  }
}

function notionUrlId(value: string): string | null {
  try {
    const url = new URL(value);
    if (!/(^|\.)notion\.(so|com|site)$/i.test(url.hostname)) return null;
    const match = url.pathname.match(/([0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i);
    const peek = url.searchParams.get("p");
    const id = peek && /^[0-9a-f]{32}$/i.test(peek) ? peek : match?.[1];
    return id?.replace(/-/g, "").toLowerCase() ?? null;
  } catch {
    return null;
  }
}

function openExternalLink(target: string): Promise<void> {
  const url = new URL(target);
  if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) {
    throw new Error(`Not a web link: ${target}`);
  }
  const [command, args] = platform() === "darwin"
    ? ["open", [url.toString()]]
    : platform() === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", url.toString()]]
      : ["xdg-open", [url.toString()]];
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore" });
    child.once("spawn", resolve);
    child.once("error", reject);
    child.unref();
  });
}
