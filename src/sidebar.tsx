import React, { useEffect, useMemo, useState } from "react";
import { Box, Text, useInput, useWindowSize } from "ink";
import type { ParentNode, PageNode } from "./notion2.js";
import { translateKey } from "./keymap.js";

interface FlatNode {
  node: PageNode;
  depth: number;
  hasChildren: boolean;
  isExpanded: boolean;
}

interface Props {
  tree: ParentNode;
  onOpen: (id: string) => void;
  onOpenDatabase: (id: string, title: string) => void;
  isActive?: boolean;
}

export function Sidebar({ tree, onOpen, onOpenDatabase, isActive = true }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState(0);
  const [scrollOffset, setScrollOffset] = useState(0);

  const { rows } = useWindowSize();
  const visibleHeight = Math.max(1, rows - 4);

  const flat: FlatNode[] = useMemo(() => {
    const out: FlatNode[] = [];
    const walk = (nodes: PageNode[], depth: number) => {
      for (const n of nodes) {
        const hasChildren = !!n.pageNode?.length;
        const isExpanded = expanded.has(n.id);
        out.push({ node: n, depth, hasChildren, isExpanded });
        if (isExpanded && hasChildren) walk(n.pageNode!, depth + 1);
      }
    };
    walk(tree.pageNode, 0);
    return out;
  }, [tree, expanded]);

  useEffect(() => {
    if (cursor >= flat.length) setCursor(Math.max(0, flat.length - 1));
  }, [flat.length, cursor]);

  useEffect(() => {
    if (cursor < scrollOffset) setScrollOffset(cursor);
    else if (cursor >= scrollOffset + visibleHeight) {
      setScrollOffset(cursor - visibleHeight + 1);
    }
  }, [cursor, visibleHeight, scrollOffset]);

  useInput((input, key) => {
    const translated = translateKey(input, key, "tree");
    if (translated.ignored) return;
    key = translated.key;
    const current = flat[cursor];
    if (!current) return;

    if (key.upArrow || input === "k") setCursor((c) => Math.max(0, c - 1));
    if (key.downArrow || input === "j") setCursor((c) => Math.min(flat.length - 1, c + 1));

    if (key.rightArrow && current.hasChildren && !current.isExpanded) {
      setExpanded((prev) => new Set(prev).add(current.node.id));
    }

    if (key.leftArrow) {
      if (current.isExpanded) {
        setExpanded((prev) => {
          const next = new Set(prev);
          next.delete(current.node.id);
          return next;
        });
      } else {
        for (let i = cursor - 1; i >= 0; i--) {
          if (flat[i].depth < current.depth) {
            setCursor(i);
            break;
          }
        }
      }
    }

    if (key.return) {
      if (current.node.objectType === "database") {
        onOpenDatabase(current.node.id, current.node.title);
      } else {
        onOpen(current.node.id);
      }
    }
  }, { isActive });

  const visible = flat.slice(scrollOffset, scrollOffset + visibleHeight);
  const hiddenAbove = scrollOffset;
  const hiddenBelow = Math.max(0, flat.length - scrollOffset - visibleHeight);

  return (
    <Box flexDirection="column">
      <Box paddingX={1}>
        <Text bold color="cyan">{tree.workspaceTitle}</Text>
      </Box>

      {hiddenAbove > 0 && (
        <Box paddingX={1}>
          <Text dimColor>↑ {hiddenAbove} more</Text>
        </Box>
      )}

      {visible.map((f, i) => {
        const absIdx = scrollOffset + i;
        const active = absIdx === cursor;
        const arrow = f.hasChildren ? (f.isExpanded ? "▾ " : "▸ ") : "  ";
        const icon = f.node.icon ? `${f.node.icon} ` : f.node.objectType === "database" ? "# " : "- ";
        return (
            <Box key={f.node.id} paddingLeft={1 + f.depth * 2}>
            <Text
                color={active ? "black" : undefined}
                backgroundColor={active ? "cyan" : undefined}
            >
                {arrow}
                {icon}
                {f.node.title}
            </Text>
            </Box>
        );
      })}

      {hiddenBelow > 0 && (
        <Box paddingX={1}>
          <Text dimColor>↓ {hiddenBelow} more</Text>
        </Box>
      )}
    </Box>
  );
}