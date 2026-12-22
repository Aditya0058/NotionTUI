import React, { useMemo, useState } from "react";
import { Box, Text, useInput } from "ink";
import type { ParentNode, PageNode } from "./notion2.js";

export type PaletteAction =
  | { type: "search" }
  | { type: "refresh" }
  | { type: "new-page" }
  | { type: "export-page" }
  | { type: "help" }
  | { type: "quit" }
  | { type: "database"; id: string; title: string };

interface Props {
  tree: ParentNode;
  isActive: boolean;
  hasCurrentPage: boolean;
  onExecute: (action: PaletteAction) => void;
  onClose: () => void;
}

interface Item {
  label: string;
  action: PaletteAction;
}

export function CommandPalette({ tree, isActive, hasCurrentPage, onExecute, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const items = useMemo<Item[]>(() => {
    const fixed: Item[] = [
      { label: "Search Workspace", action: { type: "search" } },
      { label: "Refresh Workspace", action: { type: "refresh" } },
      { label: "Help", action: { type: "help" } },
      { label: "Quit", action: { type: "quit" } },
    ];
    if (hasCurrentPage) {
      fixed.splice(1, 0,
        { label: "New Page", action: { type: "new-page" } },
        { label: "Export Page", action: { type: "export-page" } },
      );
    }
    return [
      ...fixed,
      ...flattenDatabases(tree.pageNode).map((database) => ({
        label: `Open ${database.title}`,
        action: { type: "database" as const, id: database.id, title: database.title },
      })),
    ];
  }, [hasCurrentPage, tree]);
  const visible = items.filter((item) => item.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()));

  useInput((input, key) => {
    if (key.escape || (key.ctrl && input.toLowerCase() === "p")) {
      onClose();
    } else if (key.upArrow) {
      setSelected((index) => Math.max(0, index - 1));
    } else if (key.downArrow) {
      setSelected((index) => Math.min(visible.length - 1, index + 1));
    } else if (key.return) {
      const item = visible[selected];
      if (item) onExecute(item.action);
    } else if (key.backspace || key.delete) {
      setQuery((value) => value.slice(0, -1));
      setSelected(0);
    } else if (!key.ctrl && !key.meta && input) {
      setQuery((value) => value + input);
      setSelected(0);
    }
  }, { isActive });

  return (
    <Box flexDirection="column" padding={1}>
      <Text bold color="cyan">Command palette</Text>
      <Text>{query || "Type a command to filter"}<Text inverse> </Text></Text>
      {visible.map((item, index) => (
        <Text
          key={`${item.action.type}:${item.label}`}
          color={index === selected ? "black" : undefined}
          backgroundColor={index === selected ? "cyan" : undefined}
        >
          {index === selected ? "▶ " : "  "}{item.label}
        </Text>
      ))}
      {visible.length === 0 && <Text dimColor>No matching commands.</Text>}
      <Text dimColor>↑/↓ select · Enter run · Esc close</Text>
    </Box>
  );
}

function flattenDatabases(nodes: PageNode[]): PageNode[] {
  return nodes.flatMap((node) => [
    ...(node.objectType === "database" ? [node] : []),
    ...flattenDatabases(node.pageNode ?? []),
  ]);
}
