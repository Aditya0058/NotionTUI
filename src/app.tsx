import { Box, Text, useApp, useInput, useWindowSize } from "ink";
import React, { useEffect, useRef, useState } from "react";
import { buildWorkspaceTree, type ParentNode } from "./notion2.js";
import { setReadOnly } from "./notion2.js";
import { Sidebar } from "./sidebar.js";
import { PageView } from "./page-view.js";
import { DatabaseView } from "./database-view.js";
import { SearchView } from "./search-view.js";
import { isOfflineError, pruneCache, readCache, writeCache } from "./cache.js";
import { CommandPalette, type PaletteAction } from "./command-palette.js";
import { keyLabel, translateKey } from "./keymap.js";

type Route =
  | { screen: "workspace" }
  | { screen: "search"; databaseId?: string }
  | { screen: "palette" }
  | { screen: "page"; pageId: string }
  | { screen: "database"; databaseId: string; title: string }
  | { screen: "help" };

export function App() {
  const { exit } = useApp();
  const { rows, columns } = useWindowSize();
  const [tree, setTree] = useState<ParentNode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [cacheWarning, setCacheWarning] = useState("");
  const [route, setRoute] = useState<Route>({ screen: "workspace" });
  const [showSidebar, setShowSidebar] = useState(true);
  const [sidebarFocus, setSidebarFocus] = useState(true);
  const [screenCapturesInput, setScreenCapturesInput] = useState(false);
  const [newPageRequest, setNewPageRequest] = useState(0);
  const [exportRequest, setExportRequest] = useState(0);
  const [readonly] = useState(() => parseBoolean(process.env.NOTION_TUI_READONLY));
  const history = useRef<Route[]>([]);
  const forwardHistory = useRef<Route[]>([]);

  useEffect(() => {
    setReadOnly(readonly);
    buildWorkspaceTree()
      .then((workspace) => {
        const configuredWorkspace = includeConfiguredDatabases(workspace);
        setTree(configuredWorkspace);
        void writeCache("workspace-tree", configuredWorkspace)
          .then(() => pruneCache())
          .then(() => setCacheWarning(""))
          .catch((cause: unknown) => setCacheWarning(`Could not save offline workspace copy: ${cause instanceof Error ? cause.message : String(cause)}`));
      })
      .catch(async (cause) => {
        if (!isOfflineError(cause)) {
          setError(cause instanceof Error ? cause.message : String(cause));
          return;
        }
        try {
          const cached = await readCache<ParentNode>("workspace-tree");
          if (cached) {
            setTree(includeConfiguredDatabases(cached.value));
            setOffline(true);
          } else {
            setError(cause instanceof Error ? cause.message : String(cause));
          }
        } catch (cacheError) {
          setError(`${cause instanceof Error ? cause.message : String(cause)}; cache read failed: ${cacheError instanceof Error ? cacheError.message : String(cacheError)}`);
        }
      });
  }, [readonly]);

  const navigate = (next: Route) => {
    setRoute((current) => {
      if (current.screen !== "help") history.current.push(current);
      forwardHistory.current = [];
      return next;
    });
    setSidebarFocus(false);
  };

  const goBack = () => {
    const previous = history.current.pop();
    if (previous) {
      forwardHistory.current.push(route);
      setRoute(previous);
    } else if (route.screen !== "workspace") {
      setRoute({ screen: "workspace" });
    }
    setSidebarFocus(false);
  };

  const goForward = () => {
    const next = forwardHistory.current.pop();
    if (next) {
      history.current.push(route);
      setRoute(next);
    }
  };

  const refreshWorkspace = () => {
    setError(null);
    void buildWorkspaceTree()
      .then((workspace) => {
        const configuredWorkspace = includeConfiguredDatabases(workspace);
        setTree(configuredWorkspace);
        setOffline(false);
        void writeCache("workspace-tree", configuredWorkspace)
          .then(() => pruneCache())
          .then(() => setCacheWarning(""))
          .catch((cause: unknown) => setCacheWarning(`Could not save offline workspace copy: ${cause instanceof Error ? cause.message : String(cause)}`));
      })
      .catch(async (cause: unknown) => {
        if (isOfflineError(cause)) {
          try {
            const cached = await readCache<ParentNode>("workspace-tree");
            if (cached) {
              setTree(includeConfiguredDatabases(cached.value));
              setOffline(true);
              return;
            }
          } catch (cacheError) {
            setError(`${cause instanceof Error ? cause.message : String(cause)}; cache read failed: ${cacheError instanceof Error ? cacheError.message : String(cacheError)}`);
            return;
          }
        }
        setError(cause instanceof Error ? cause.message : String(cause));
      });
  };

  useInput((input, key) => {
    if (screenCapturesInput || route.screen === "search" || route.screen === "palette") {
      if (key.ctrl && input.toLowerCase() === "c") exit();
      return;
    }
    const translated = translateKey(
      input,
      key,
      route.screen === "workspace" && sidebarFocus
        ? "tree"
        : route.screen === "page" || route.screen === "database"
          ? "page"
          : "global",
    );
    if (translated.ignored) return;
    input = translated.input;
    key = translated.key;
    if (route.screen === "help") {
      setRoute(history.current.pop() ?? { screen: "workspace" });
      return;
    }
    if (key.ctrl && input.toLowerCase() === "c") {
      exit();
      return;
    }
    if (input === "q") {
      exit();
      return;
    }
    if (key.ctrl && input.toLowerCase() === "b") {
      setShowSidebar((visible) => !visible);
      setSidebarFocus(false);
      return;
    }
    if (key.tab) {
      setSidebarFocus((focused) => !focused);
      return;
    }
    if (key.ctrl && input.toLowerCase() === "p") {
      navigate({ screen: "palette" });
      return;
    }
    if (input === "?") {
      history.current.push(route);
      setRoute({ screen: "help" });
      return;
    }
    if (input === "r" && route.screen === "workspace" && sidebarFocus) {
      refreshWorkspace();
      return;
    }
    if (input === "[" && (route.screen === "page" || route.screen === "database")) {
      goBack();
      return;
    }
    if (input === "]" && (route.screen === "page" || route.screen === "database")) {
      goForward();
      return;
    }
    if (key.escape) {
      if (route.screen === "workspace" && showSidebar && sidebarFocus) return;
      goBack();
    }
  });

  if (error) {
    return (
      <Box flexDirection="column" padding={1}>
        <Text color="red">Failed to load workspace: {error}</Text>
        <Text dimColor>Check NOTION_API_KEY and your integration’s page access.</Text>
      </Box>
    );
  }

  if (!tree) {
    return <Box padding={1}><Text>Loading workspace…</Text></Box>;
  }

  const openPage = (pageId: string) => navigate({ screen: "page", pageId });
  const openDatabase = (databaseId: string, title: string) =>
    navigate({ screen: "database", databaseId, title });
  const contentWidth = Math.max(20, columns - (showSidebar ? 38 : 2));
  const executePaletteAction = (action: PaletteAction) => {
    switch (action.type) {
      case "search":
      {
        const previous = history.current.at(-1);
        navigate({
          screen: "search",
          ...(previous?.screen === "database" ? { databaseId: previous.databaseId } : {}),
        });
        break;
      }
      case "database":
        openDatabase(action.id, action.title);
        break;
      case "refresh":
        refreshWorkspace();
        break;
      case "new-page":
        setRoute(history.current.pop() ?? { screen: "workspace" });
        setNewPageRequest((request) => request + 1);
        break;
      case "export-page":
        setRoute(history.current.pop() ?? { screen: "workspace" });
        setExportRequest((request) => request + 1);
        break;
      case "help":
        history.current.push(route);
        setRoute({ screen: "help" });
        break;
      case "quit":
        exit();
        break;
    }
  };

  return (
    <Box flexDirection="column" height={rows}>
      <Box flexDirection="row" flexGrow={1}>
        {showSidebar && (
          <Box width={36} borderStyle="single" borderColor={sidebarFocus ? "cyan" : "gray"} flexShrink={0}>
            <Sidebar
              tree={tree}
              onOpen={openPage}
              onOpenDatabase={openDatabase}
              isActive={sidebarFocus && route.screen !== "search" && route.screen !== "palette" && route.screen !== "help"}
            />
          </Box>
        )}
        <Box flexDirection="column" width={contentWidth} flexGrow={1} borderStyle="single" borderColor="gray">
          {route.screen === "page" && (
            <PageView
              key={route.pageId}
              pageId={route.pageId}
              isActive={!sidebarFocus}
              readOnly={readonly}
              onBack={goBack}
              onCaptureChange={setScreenCapturesInput}
              newPageRequest={newPageRequest}
              exportRequest={exportRequest}
              onOpenPage={openPage}
              onOpenDatabase={openDatabase}
            />
          )}
          {route.screen === "database" && (
            <DatabaseView
              key={route.databaseId}
              title={route.title}
              databaseId={route.databaseId}
              isActive={!sidebarFocus}
              readOnly={readonly}
              onCaptureChange={setScreenCapturesInput}
              onOpenPage={openPage}
            />
          )}
          {route.screen === "search" && (
            <SearchView
              isActive
              databaseId={route.databaseId}
              onOpenPage={openPage}
              onOpenDatabase={openDatabase}
              onBack={goBack}
            />
          )}
          {route.screen === "palette" && (
            <CommandPalette
              tree={tree}
              isActive
              hasCurrentPage={history.current.at(-1)?.screen === "page"}
              onExecute={executePaletteAction}
              onClose={goBack}
            />
          )}
          {route.screen === "workspace" && (
            <Box flexDirection="column" flexGrow={1} alignItems="center" justifyContent="center" padding={2}>
              <Text bold color="magenta">{NOTION_LOGO}</Text>
              <Text bold color="cyan">Welcome to Notion TUI</Text>
              <Text dimColor>{tree.workspaceTitle}</Text>
              <Box flexDirection="column" marginTop={1} alignItems="center">
                <Text dimColor>Ctrl+P Search Workspace</Text>
                <Text dimColor>Tab focus sidebar · Ctrl+B toggle sidebar</Text>
                <Text dimColor>Open a page or database from the workspace tree</Text>
                {offline && <Text color="yellow">Offline · showing the saved workspace tree</Text>}
                {cacheWarning && <Text color="yellow">{cacheWarning}</Text>}
              </Box>
            </Box>
          )}
          {route.screen === "help" && <HelpScreen readonly={readonly} />}
        </Box>
      </Box>
      <Box justifyContent="space-between" paddingX={1}>
        <Text dimColor>
          {route.screen === "page"
            ? `${keyLabel("edit")} edit · ${keyLabel("properties")} properties · ${keyLabel("todos")} to-dos · ${keyLabel("links")} links · ${keyLabel("comments")} comments · ${keyLabel("find")} find · ${keyLabel("archive")} archive`
            : route.screen === "database"
              ? `Enter open · ${keyLabel("row_new")} new · ${keyLabel("row_sort")} sort · ${keyLabel("row_filter")} filter · ${keyLabel("row_view")} views · ${keyLabel("row_more")} more · ${keyLabel("row_clear_filter")} clear`
              : `${keyLabel("palette")} search · ${keyLabel("help")} help · ${keyLabel("focus")} focus · ${keyLabel("sidebar")} sidebar · ${keyLabel("quit")} quit`}
        </Text>
        {readonly && <Text color="yellow">READ ONLY</Text>}
      </Box>
    </Box>
  );
}

function HelpScreen({ readonly }: { readonly: boolean }) {
  return (
    <Box flexDirection="column" padding={1}>
      <Text bold color="cyan">Keyboard help</Text>
      <Text>Global: {keyLabel("palette")} search, {keyLabel("sidebar")} toggle sidebar, {keyLabel("focus")} change focus, {keyLabel("help")} close help, {keyLabel("quit")} quit.</Text>
      <Text>Page: {keyLabel("edit")} edit, {keyLabel("properties")} properties, {keyLabel("todos")} to-dos, {keyLabel("links")} follow a link, {keyLabel("comments")} comments, {keyLabel("find")} find, {keyLabel("archive")} archive, {keyLabel("new_page")} new child page, {keyLabel("reload")} reload, Esc back.</Text>
      <Text>Database: Enter open row, {keyLabel("row_new")} new row, {keyLabel("row_sort")} sort, {keyLabel("row_filter")} title filter, {keyLabel("row_property_filter")} property filter, {keyLabel("row_view")} saved view, {keyLabel("row_clear_filter")} clear, {keyLabel("row_more")} load more, {keyLabel("row_reload")} reload.</Text>
      <Text>Sidebar: ↑/↓ move, ←/→ collapse or expand, Enter open, {keyLabel("tree_reload")} reload workspace.</Text>
      {readonly && <Text color="yellow">Read-only mode is enabled; changes to Notion are disabled.</Text>}
      <Text dimColor>Press any key to close.</Text>
    </Box>
  );
}

function parseBoolean(value: string | undefined): boolean {
  return value === "1" || value?.toLowerCase() === "true" || value?.toLowerCase() === "yes";
}

const NOTION_LOGO = `⠀⠀⠐⢶⣶⣶⣶⣾⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣶⣄⡀⠀⠀⠀⠀
⢰⣄⠀⠀⠙⢿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠿⠿⠿⠿⠿⠿⠿⠿⠗⠀⠀⠀
⢸⣿⣷⣄⠀⠀⠉⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⣀⣀⡀
⢸⣿⣿⣿⡇⠀⢠⣶⣶⣶⣶⣶⣶⣶⣶⣶⣶⣿⣿⣿⣿⣿⣿⣿⣿⣿⡇
⢸⣿⣿⣿⡇⠀⢸⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠿⠿⠿⠛⣿⣿⡇
⢸⣿⣿⣿⡇⠀⢸⣿⣿⣿⣏⣀⠀⠀⠀⠀⠻⣿⣿⣷⣶⠀⠀⣾⣿⣿⡇
⢸⣿⣿⣿⡇⠀⢸⣿⣿⣿⣿⣿⠀⠀⠀⠀⠀⠙⣿⣿⣿⠀⠀⣿⣿⣿⡇
⢸⣿⣿⣿⡇⠀⢸⣿⣿⣿⣿⣿⠀⠀⣷⡀⠀⠀⠈⢿⣿⠀⠀⣿⣿⣿⡇
⢸⣿⣿⣿⡇⠀⢸⣿⣿⣿⣿⣿⠀⠀⣿⣿⣄⠀⠀⠀⢻⠀⠀⣿⣿⣿⡇
⢸⣿⣿⣿⡇⠀⢸⣿⣿⣿⣿⣿⠀⠀⣿⣿⣿⣆⠀⠀⠀⠀⠀⣿⣿⣿⡇
⠈⢿⣿⣿⡇⠀⢸⣿⣿⣿⣿⣿⠀⠀⠿⢿⣿⣿⣧⡀⠀⠀⠀⣿⣿⣿⡇
⠀⠀⠻⣿⡇⠀⢸⣿⣿⣿⣯⣤⣤⣤⣤⣾⣿⣿⣿⣿⣷⣦⣴⣶⣿⣿⡇
⠀⠀⠀⠙⠇⠀⢸⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠿⠿⠿⠿⠃
⠀⠀⠀⠀⠀⠀⠈⠉⠉⠉⠉⠉⠉⠉⠉⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀`;

function includeConfiguredDatabases(tree: ParentNode): ParentNode {
  const serialized = process.env.NOTION_TUI_DATABASES;
  if (!serialized) return tree;
  const parsed: unknown = JSON.parse(serialized);
  if (!Array.isArray(parsed)) throw new Error("configured databases must be a list");
  const configs = parsed.map((entry: unknown) => {
    if (typeof entry !== "object" || entry === null) {
      throw new Error("each configured database needs a string id, name, and optional icon");
    }
    const config = entry as Record<string, unknown>;
    if (typeof config.id !== "string" || typeof config.name !== "string" ||
        (config.icon !== undefined && typeof config.icon !== "string")) {
      throw new Error("each configured database needs a string id, name, and optional icon");
    }
    return {
      id: config.id,
      name: config.name,
      ...(typeof config.icon === "string" ? { icon: config.icon } : {}),
    };
  });
  if (configs.length === 0) return tree;
  const byId = new Map(configs.map((database) => [database.id, database]));
  const found = new Set<string>();
  const updateNodes = (nodes: ParentNode["pageNode"]): ParentNode["pageNode"] =>
    nodes.map((node) => {
      const configured = byId.get(node.id);
      if (configured && node.objectType === "database") found.add(node.id);
      return {
        ...node,
        ...(configured && node.objectType === "database"
          ? { title: configured.name, ...(configured.icon ? { icon: configured.icon } : {}) }
          : {}),
        ...(node.pageNode ? { pageNode: updateNodes(node.pageNode) } : {}),
      };
    });
  const pageNode = updateNodes(tree.pageNode);
  for (const database of configs) {
    if (found.has(database.id)) continue;
    pageNode.push({
      id: database.id,
      title: database.name,
      parentId: null,
      objectType: "database",
      ...(database.icon ? { icon: database.icon } : {}),
    });
  }
  return { ...tree, pageNode };
}
