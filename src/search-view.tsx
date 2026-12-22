import React, { useEffect, useRef, useState } from "react";
import { Box, Text, useInput } from "ink";
import {
  searchDatabase,
  searchWorkspace,
  type ObjectType,
  type WorkspaceSearchResult,
} from "./notion2.js";

interface Props {
  isActive: boolean;
  databaseId?: string;
  onOpenPage: (id: string) => void;
  onOpenDatabase: (id: string, title: string) => void;
  onBack: () => void;
}

export function SearchView({ isActive, databaseId, onOpenPage, onOpenDatabase, onBack }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<WorkspaceSearchResult[]>([]);
  const [cursor, setCursor] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [databaseScope, setDatabaseScope] = useState(Boolean(databaseId));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSequence = useRef(0);

  const search = (term: string, cursor?: string) => databaseScope && databaseId
    ? searchDatabase(databaseId, term, cursor)
    : searchWorkspace(term, cursor);

  useEffect(() => {
    if (!query.trim()) {
      requestSequence.current++;
      setResults([]);
      setNextCursor(null);
      setHasMore(false);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const sequence = ++requestSequence.current;
    const timer = setTimeout(() => {
      setLoading(true);
      setResults([]);
      setNextCursor(null);
      setHasMore(false);
      search(query.trim())
        .then((response) => {
          if (!cancelled && requestSequence.current === sequence) {
            setResults(response.results);
            setCursor(0);
            setNextCursor(response.nextCursor);
            setHasMore(response.hasMore);
            setError(null);
          }
        })
        .catch((cause) => {
          if (!cancelled && requestSequence.current === sequence) {
            setError(cause instanceof Error ? cause.message : String(cause));
          }
        })
        .finally(() => {
          if (!cancelled && requestSequence.current === sequence) setLoading(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, databaseScope, databaseId]);

  const loadMore = (selectNext = false) => {
    if (!hasMore || !nextCursor || loading || !query.trim()) return;
    const sequence = ++requestSequence.current;
    setLoading(true);
    search(query.trim(), nextCursor)
      .then((response) => {
        if (requestSequence.current !== sequence) return;
        setResults((current) => [...current, ...response.results]);
        if (selectNext && response.results.length > 0) setCursor(results.length);
        setNextCursor(response.nextCursor);
        setHasMore(response.hasMore);
        setError(null);
      })
      .catch((cause) => {
        if (requestSequence.current === sequence) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      })
      .finally(() => {
        if (requestSequence.current === sequence) setLoading(false);
      });
  };

  useInput((input, key) => {
    if (databaseId && key.ctrl && input.toLowerCase() === "t") {
      setDatabaseScope((value) => !value);
      setCursor(0);
      setError(null);
      return;
    }
    if (key.escape) {
      onBack();
      return;
    }
    if (key.upArrow) {
      setCursor((value) => Math.max(0, value - 1));
      return;
    }
    if (key.downArrow) {
      if (cursor >= results.length - 1 && hasMore && !loading) {
        loadMore(true);
        return;
      }
      setCursor((value) => Math.min(Math.max(0, results.length - 1), value + 1));
      return;
    }
    if (key.return) {
      const selected = results[cursor];
      if (selected) openResult(selected, onOpenPage, onOpenDatabase);
      return;
    }
    if (key.backspace || key.delete) {
      setQuery((value) => value.slice(0, -1));
      return;
    }
    if (!key.ctrl && !key.meta && input.length > 0) {
      setQuery((value) => value + input);
    }
  }, { isActive });

  return (
    <Box flexDirection="column" padding={1}>
      <Text bold color="cyan">{databaseScope ? "Search database" : "Search workspace"}</Text>
      <Text>
        <Text color="yellow">/ </Text>{query}<Text inverse> </Text>
      </Text>
      <Text dimColor>
        Type to search · ↑/↓ select{hasMore ? " and load more" : ""} · Enter open ·
        {databaseId ? "Ctrl+T scope · " : ""}Esc back
      </Text>
      {loading && <Text dimColor>Searching…</Text>}
      {error && <Text color="red">{error}</Text>}
      {!loading && !error && query.trim() && results.length === 0 && (
        <Text dimColor>No pages or databases found.</Text>
      )}
      {results.map((result, index) => (
        <Text
          key={`${result.objectType}:${result.id}`}
          color={cursor === index ? "black" : undefined}
          backgroundColor={cursor === index ? "cyan" : undefined}
        >
          {cursor === index ? "▶ " : "  "}
          {result.objectType === "database" ? "▦ " : "▤ "}
          {result.title}
          <Text dimColor>  {result.objectType}</Text>
        </Text>
      ))}
      {hasMore && !loading && <Text dimColor>More results available · move down to load</Text>}
    </Box>
  );
}

function openResult(
  result: WorkspaceSearchResult,
  onOpenPage: (id: string) => void,
  onOpenDatabase: (id: string, title: string) => void,
): void {
  const objectType: ObjectType = result.objectType;
  if (objectType === "database") onOpenDatabase(result.id, result.title);
  else onOpenPage(result.id);
}
