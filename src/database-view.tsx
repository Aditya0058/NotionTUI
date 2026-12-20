import { Box, Text, useInput, useWindowSize } from "ink";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { fitCell, formatPropertyValue } from "./database-format.js";
import {
  getDataSourceInfo,
  getDataSourcePage,
  getDatabaseDataSources,
  type DataSourceInfo,
} from "./notion2.js";
import type { PageObjectResponse } from "@notionhq/client";

interface Props {
  title: string;
  databaseId?: string;
  dataSourceId?: string;
}

export function DatabaseView({ title, databaseId, dataSourceId }: Props) {
  const { columns } = useWindowSize();
  const [sources, setSources] = useState<DataSourceInfo[]>([]);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [rows, setRows] = useState<PageObjectResponse[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingSources, setLoadingSources] = useState(true);
  const [loadingRows, setLoadingRows] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeSource = sources[sourceIndex];
  const activeSourceId = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingSources(true);
    setError(null);
    const loadSources = dataSourceId
      ? getDataSourceInfo(dataSourceId).then((source) => [source])
      : databaseId
        ? getDatabaseDataSources(databaseId)
        : Promise.reject(new Error("Database has no database or data source ID"));

    loadSources
      .then((result) => {
        if (!cancelled) {
          setSources(result);
          setSourceIndex(0);
          setLoadingSources(false);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
          setLoadingSources(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [databaseId, dataSourceId]);

  useEffect(() => {
    const sourceId = activeSource?.id ?? null;
    activeSourceId.current = sourceId;
    setRows([]);
    setCursor(null);
    setHasMore(false);
    if (!sourceId) return;

    let cancelled = false;
    setLoadingRows(true);
    setError(null);
    getDataSourcePage(sourceId)
      .then((page) => {
        if (!cancelled) {
          setRows(page.pages);
          setCursor(page.nextCursor);
          setHasMore(page.hasMore);
          setLoadingRows(false);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
          setLoadingRows(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeSource?.id]);

  useInput((input) => {
    if (input === "[") {
      if (sources.length > 1) setSourceIndex((index) => Math.max(0, index - 1));
    } else if (input === "]") {
      if (sources.length > 1) {
        setSourceIndex((index) => Math.min(sources.length - 1, index + 1));
      }
    } else if (input === "n" && activeSource && hasMore && !loadingRows && cursor) {
      const sourceId = activeSource.id;
      setLoadingRows(true);
      getDataSourcePage(sourceId, cursor)
        .then((page) => {
          if (activeSourceId.current === sourceId) {
            setRows((current) => [...current, ...page.pages]);
            setCursor(page.nextCursor);
            setHasMore(page.hasMore);
          }
        })
        .catch((cause) => {
          if (activeSourceId.current === sourceId) {
            setError(cause instanceof Error ? cause.message : String(cause));
          }
        })
        .finally(() => {
          if (activeSourceId.current === sourceId) setLoadingRows(false);
        });
    }
  });

  const visibleProperties = useMemo(() => {
    const names = activeSource?.propertyNames ?? [];
    const availableWidth = Math.max(20, columns - 44);
    const maxProperties = Math.max(1, Math.floor((availableWidth + 3) / 15));
    return names.slice(0, maxProperties);
  }, [activeSource, columns]);
  const cellWidth = Math.max(
    8,
    Math.floor((Math.max(20, columns - 44) - 3 * Math.max(0, visibleProperties.length - 1)) /
      Math.max(1, visibleProperties.length)),
  );

  if (loadingSources) {
    return <Box padding={1}><Text>Loading database…</Text></Box>;
  }
  if (error && !activeSource) {
    return <Box padding={1}><Text color="red">{error}</Text></Box>;
  }
  if (!activeSource) {
    return <Box padding={1}><Text dimColor>This database has no data sources.</Text></Box>;
  }

  return (
    <Box flexDirection="column" padding={1}>
      <Box flexDirection="column" marginBottom={1}>
        <Text bold color="cyan">{title}</Text>
        <Text dimColor>
          {sources.length > 1
            ? `Data source ${sourceIndex + 1}/${sources.length}: ${activeSource.title}  [ / ] switch`
            : activeSource.title}
          {hasMore ? "  n: load more" : ""}
        </Text>
      </Box>
      {error && <Text color="red">{error}</Text>}
      {visibleProperties.length > 0 && (
        <Text bold color="yellow">
          {visibleProperties.map((name) => fitCell(name, cellWidth)).join(" │ ")}
          {activeSource.propertyNames.length > visibleProperties.length ? " │ …" : ""}
        </Text>
      )}
      {rows.map((row) => (
        <Text key={row.id}>
          {visibleProperties
            .map((name) => {
              const property = row.properties[name];
              return fitCell(property ? formatPropertyValue(property) : "", cellWidth);
            })
            .join(" │ ")}
          {activeSource.propertyNames.length > visibleProperties.length ? " │ …" : ""}
        </Text>
      ))}
      {!loadingRows && rows.length === 0 && (
        <Text dimColor>No rows in this data source.</Text>
      )}
      {loadingRows && <Text dimColor>{rows.length ? "Loading more rows…" : "Loading rows…"}</Text>}
    </Box>
  );
}
