import type { Key } from "ink";

type Scope = "global" | "page" | "rows" | "tree";
type Action = { name: string; scope: Exclude<Scope, "global"> | "global"; key: string };

const actions: Action[] = [
  { name: "help", scope: "global", key: "?" },
  { name: "palette", scope: "global", key: "ctrl+p" },
  { name: "sidebar", scope: "global", key: "ctrl+b" },
  { name: "focus", scope: "global", key: "tab" },
  { name: "quit", scope: "global", key: "q" },
  { name: "new_page", scope: "global", key: "ctrl+n" },
  { name: "edit", scope: "page", key: "e" },
  { name: "properties", scope: "page", key: "p" },
  { name: "todos", scope: "page", key: "t" },
  { name: "links", scope: "page", key: "o" },
  { name: "comments", scope: "page", key: "c" },
  { name: "back", scope: "page", key: "[" },
  { name: "forward", scope: "page", key: "]" },
  { name: "find", scope: "page", key: "/" },
  { name: "find_next", scope: "page", key: "n" },
  { name: "find_previous", scope: "page", key: "N" },
  { name: "archive", scope: "page", key: "D" },
  { name: "reload", scope: "page", key: "r" },
  { name: "row_new", scope: "rows", key: "n" },
  { name: "row_sort", scope: "rows", key: "s" },
  { name: "row_filter", scope: "rows", key: "/" },
  { name: "row_reload", scope: "rows", key: "r" },
  { name: "row_more", scope: "rows", key: "m" },
  { name: "row_property_filter", scope: "rows", key: "p" },
  { name: "row_clear_filter", scope: "rows", key: "P" },
  { name: "row_view", scope: "rows", key: "v" },
  { name: "tree_reload", scope: "tree", key: "r" },
];

const reserved = new Set([
  "ctrl+c", "esc", "enter", "up", "down", "left", "right", "pgup", "pgdown",
  "home", "end", "j", "k", "h", "l", " ", "g", "G", "f", "b", "u", "d",
  "ctrl+u", "ctrl+d", "ctrl+t",
]);
const keyPattern = /^(?:\S|ctrl\+[abd-hj-ln-z]|alt\+\S|f(?:[1-9]|1[0-2])|tab|shift\+tab)$/;

function readOverrides(): Record<string, string> {
  const serialized = process.env.NOTION_TUI_KEYS;
  if (!serialized) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch (cause) {
    throw new Error(`keys: invalid key configuration: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("keys: expected an object of action names to keys");
  }
  const overrides = parsed as Record<string, unknown>;
  const names = Object.keys(overrides).sort();
  for (const name of names) {
    if (!actions.some((action) => action.name === name)) {
      throw new Error(`keys: unknown action "${name}"`);
    }
    const key = overrides[name];
    if (typeof key !== "string" || key.length === 0 || reserved.has(key) || !keyPattern.test(key)) {
      throw new Error(`keys: ${name}: invalid or reserved key ${JSON.stringify(key)}`);
    }
  }
  const configured = new Map(actions.map((action) => [
    action.name,
    typeof overrides[action.name] === "string" ? overrides[action.name] as string : action.key,
  ]));
  for (const screen of ["page", "rows", "tree"] as const) {
    const owners = new Map<string, string>();
    for (const action of actions) {
      if (action.scope !== "global" && action.scope !== screen) continue;
      const key = configured.get(action.name)!;
      const previous = owners.get(key);
      if (previous) throw new Error(`keys: ${JSON.stringify(key)} is bound to both ${previous} and ${action.name}`);
      owners.set(key, action.name);
    }
  }
  return Object.fromEntries(configured);
}

const overrides = readOverrides();

export function keyLabel(actionName: string): string {
  const action = actions.find((item) => item.name === actionName);
  return action ? overrides[actionName] ?? action.key : "";
}

function keyName(input: string, key: Key): string {
  if (key.tab) return key.shift ? "shift+tab" : "tab";
  if (key.ctrl && input) return `ctrl+${input.toLowerCase()}`;
  if (key.meta && input) return `alt+${input}`;
  return input;
}

function keyEvent(defaultKey: string, original: Key): { input: string; key: Key } {
  const key: Key = {
    ...original,
    upArrow: false,
    downArrow: false,
    leftArrow: false,
    rightArrow: false,
    pageDown: false,
    pageUp: false,
    home: false,
    end: false,
    return: false,
    escape: false,
    ctrl: false,
    shift: false,
    tab: false,
    backspace: false,
    delete: false,
    meta: false,
    super: false,
    hyper: false,
    capsLock: false,
    numLock: false,
  };
  if (defaultKey === "tab") return { input: "\t", key: { ...key, tab: true } };
  if (defaultKey.startsWith("ctrl+")) {
    return { input: defaultKey.slice(5), key: { ...key, ctrl: true } };
  }
  if (defaultKey.startsWith("alt+")) {
    return { input: defaultKey.slice(4), key: { ...key, meta: true } };
  }
  return { input: defaultKey, key };
}

export function translateKey(
  input: string,
  key: Key,
  scope: Scope,
  typing = false,
): { input: string; key: Key; ignored: boolean } {
  if (Object.keys(overrides).length === 0 || key.eventType === "release") {
    return { input, key, ignored: false };
  }
  const pressed = keyName(input, key);
  const scopes: Scope[] = typing
    ? ["global"]
    : [scope, "global"];
  const isText = !key.ctrl && !key.meta && !key.tab && input.length > 0;
  if (typing && isText) return { input, key, ignored: false };
  for (const activeScope of scopes) {
    const action = actions.find((item) => {
      if (item.scope !== activeScope && item.scope !== "global") return false;
      if (typing && !item.key.startsWith("ctrl+")) return false;
      return (overrides[item.name] ?? item.key) === pressed &&
        (overrides[item.name] ?? item.key) !== item.key;
    });
    if (action) return { ...keyEvent(action.key, key), ignored: false };
  }
  for (const activeScope of scopes) {
    const unbound = actions.some((item) =>
      (item.scope === activeScope || item.scope === "global") &&
      (overrides[item.name] ?? item.key) !== item.key &&
      item.key === pressed);
    if (unbound) return { input, key, ignored: true };
  }
  return { input, key, ignored: false };
}
