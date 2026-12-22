import { Box, Text, useInput, useWindowSize } from "ink";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fitCell, formatPageTitle, formatPropertyValue } from "./database-format.js";
import {
  createPageMarkdown,
  getDataSourceInfo,
  getDataSourcePage,
  getDatabaseDataSources,
  getFilterableProperties,
  listDatabaseViews,
  queryDatabaseView,
  type DataSourceInfo,
  type FilterPropertyInfo,
  type NotionView,
} from "./notion2.js";
import { isOfflineError, readCache, writeCache } from "./cache.js";
import type { PageObjectResponse } from "@notionhq/client";
import { translateKey } from "./keymap.js";

type Mode = "rows" | "title-filter" | "new-row" | "properties" | "conditions" | "filter-value" | "views";
type FilterChoice = { label: string; condition: Record<string, unknown> };

interface Props {
  title: string;
  databaseId?: string;
  dataSourceId?: string;
  isActive?: boolean;
  readOnly?: boolean;
  onCaptureChange?: (capturing: boolean) => void;
  onOpenPage?: (id: string) => void;
}

export function DatabaseView({
  title,
  databaseId,
  dataSourceId,
  isActive = true,
  readOnly = false,
  onCaptureChange,
  onOpenPage,
}: Props) {
  const { columns, rows: terminalRows } = useWindowSize();
  const [sources, setSources] = useState<DataSourceInfo[]>([]);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [items, setItems] = useState<PageObjectResponse[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingSources, setLoadingSources] = useState(true);
  const [loadingRows, setLoadingRows] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("rows");
  const [selectedRow, setSelectedRow] = useState(0);
  const [input, setInput] = useState("");
  const [titleFilter, setTitleFilter] = useState("");
  const [sortIndex, setSortIndex] = useState(0);
  const [properties, setProperties] = useState<FilterPropertyInfo[]>([]);
  const [propertyIndex, setPropertyIndex] = useState(0);
  const [conditions, setConditions] = useState<FilterChoice[]>([]);
  const [conditionIndex, setConditionIndex] = useState(0);
  const [propertyFilter, setPropertyFilter] = useState<Record<string, unknown> | null>(null);
  const [filterLabel, setFilterLabel] = useState("");
  const [views, setViews] = useState<NotionView[]>([]);
  const [viewIndex, setViewIndex] = useState(0);
  const [activeView, setActiveView] = useState<NotionView | null>(null);
  const [viewQueryId, setViewQueryId] = useState("");
  const [notice, setNotice] = useState("");
  const [offline, setOffline] = useState(false);
  const activeSource = sources[sourceIndex];
  const activeSourceId = useRef<string | null>(null);
  const sortOptions = ["Notion order", "Title A–Z", "Last edited"];

  useEffect(() => {
    onCaptureChange?.(mode !== "rows");
    return () => onCaptureChange?.(false);
  }, [mode, onCaptureChange]);

  useEffect(() => {
    let cancelled = false;
    setLoadingSources(true);
    setError(null);
    const request = dataSourceId
      ? getDataSourceInfo(dataSourceId).then((source) => [source])
      : databaseId
        ? getDatabaseDataSources(databaseId)
        : Promise.reject(new Error("Database has no database or data source ID"));
    request.then((result) => {
      if (!cancelled) {
        setSources(result);
        setSourceIndex(0);
        setLoadingSources(false);
      }
    }).catch((cause) => {
      if (!cancelled) {
        setError(cause instanceof Error ? cause.message : String(cause));
        setLoadingSources(false);
      }
    });
    return () => { cancelled = true; };
  }, [databaseId, dataSourceId]);

  const loadFirst = useCallback(async (sourceId: string) => {
    activeSourceId.current = sourceId;
    setLoadingRows(true);
    setError(null);
    setItems([]);
    setSelectedRow(0);
    try {
      if (activeView) {
        const page = await queryDatabaseView(activeView.id);
        if (activeSourceId.current !== sourceId) return;
        setItems(page.pages);
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
        setViewQueryId(page.queryId);
      } else {
        const page = await getDataSourcePage(sourceId, undefined, {
          pageSize: 25,
          ...(propertyFilter ? { filter: propertyFilter } : {}),
        });
        if (activeSourceId.current !== sourceId) return;
        setItems(page.pages);
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
        setOffline(false);
        void writeCache(`database:${sourceId}:${JSON.stringify(propertyFilter)}`, page)
          .catch((cause: unknown) => setNotice(`Could not save offline rows: ${errorText(cause)}`));
      }
    } catch (cause) {
      if (activeSourceId.current === sourceId) {
        if (isOfflineError(cause) && !activeView) {
          try {
            const cached = await readCache<Awaited<ReturnType<typeof getDataSourcePage>>>(
              `database:${sourceId}:${JSON.stringify(propertyFilter)}`,
            );
            if (cached) {
              setItems(cached.value.pages);
              setCursor(null);
              setHasMore(false);
              setOffline(true);
              setError(null);
            } else {
              setError(errorText(cause));
            }
          } catch (cacheError) {
            setError(`${errorText(cause)}; cache read failed: ${errorText(cacheError)}`);
          }
        } else {
          setError(errorText(cause));
        }
      }
    } finally {
      if (activeSourceId.current === sourceId) setLoadingRows(false);
    }
  }, [activeSource?.propertyNames, activeView, propertyFilter, sortIndex]);

  useEffect(() => {
    if (activeSource) void loadFirst(activeSource.id);
  }, [activeSource?.id, loadFirst]);

  const visibleItems = useMemo(() => {
    const filtered = titleFilter.trim()
      ? items.filter((page) => formatPageTitle(page).toLocaleLowerCase().includes(titleFilter.toLocaleLowerCase()))
      : items;
    if (sortIndex === 1) return [...filtered].sort((a, b) => formatPageTitle(a).localeCompare(formatPageTitle(b)));
    if (sortIndex === 2) return [...filtered].sort((a, b) => b.last_edited_time.localeCompare(a.last_edited_time));
    return filtered;
  }, [items, sortIndex, titleFilter]);

  const loadMore = async () => {
    if (!hasMore || loadingRows || !activeSource) return;
    setLoadingRows(true);
    setError(null);
    try {
      if (activeView) {
        const page = await queryDatabaseView(activeView.id, viewQueryId, cursor ?? undefined);
        setItems((current) => [...current, ...page.pages]);
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
      } else {
        const page = await getDataSourcePage(activeSource.id, cursor ?? undefined, {
          pageSize: 25,
          ...(propertyFilter ? { filter: propertyFilter } : {}),
        });
        setItems((current) => [...current, ...page.pages]);
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoadingRows(false);
    }
  };

  useInput((inputKey, key) => {
    if (mode === "rows") {
      const translated = translateKey(inputKey, key, "rows");
      if (translated.ignored) return;
      inputKey = translated.input;
      key = translated.key;
      if (inputKey === "[" && sources.length > 1) setSourceIndex((index) => Math.max(0, index - 1));
      else if (inputKey === "]" && sources.length > 1) setSourceIndex((index) => Math.min(sources.length - 1, index + 1));
      else if (key.upArrow || inputKey === "k") setSelectedRow((index) => Math.max(0, index - 1));
      else if (key.downArrow || inputKey === "j") setSelectedRow((index) => Math.min(visibleItems.length - 1, index + 1));
      else if (key.return) {
        const page = visibleItems[selectedRow];
        if (page) onOpenPage?.(page.id);
      } else if (inputKey === "n") {
        if (readOnly) setNotice("Read-only mode: creating rows is disabled");
        else {
          setInput("");
          setMode("new-row");
        }
      } else if (inputKey === "s") {
        setSortIndex((index) => (index + 1) % sortOptions.length);
      } else if (inputKey === "/") {
        setInput(titleFilter);
        setMode("title-filter");
      } else if (inputKey === "p" && activeSource) {
        void getFilterableProperties(activeSource.id)
          .then((result) => {
            setProperties(result);
            setPropertyIndex(0);
            setMode("properties");
          })
          .catch((cause) => setError(errorText(cause)));
      } else if (inputKey === "v" && databaseId) {
        void listDatabaseViews(databaseId)
          .then((result) => {
            setViews(result);
            setViewIndex(0);
            setMode("views");
          })
          .catch((cause) => setError(errorText(cause)));
      } else if (inputKey === "P") {
        setPropertyFilter(null);
        setFilterLabel("");
        setActiveView(null);
        setTitleFilter("");
        setNotice("Showing all rows");
      } else if (inputKey === "m") {
        void loadMore();
      } else if (inputKey === "r" && activeSource) {
        void loadFirst(activeSource.id);
      }
      return;
    }

    if (mode === "title-filter" || mode === "new-row" || mode === "filter-value") {
      if (key.escape) {
        setMode("rows");
      } else if (key.return) {
        if (mode === "title-filter") {
          setTitleFilter(input);
          setMode("rows");
        } else if (mode === "new-row" && activeSource) {
          const titleText = input.trim();
          if (!titleText) {
            setNotice("The title cannot be empty");
            return;
          }
          setLoadingRows(true);
          void createPageMarkdown(activeSource.id, "data_source_id", `# ${titleText}`)
            .then((created) => {
              setMode("rows");
              onOpenPage?.(created.id);
              return loadFirst(activeSource.id);
            })
            .catch((cause) => setError(errorText(cause)))
            .finally(() => setLoadingRows(false));
        } else if (mode === "filter-value") {
          const property = properties[propertyIndex];
          if (!property) return;
          try {
            const condition = buildValueFilter(property, input);
            setPropertyFilter(condition.filter);
            setFilterLabel(`${property.name} ${condition.label}`);
            setActiveView(null);
            setMode("rows");
          } catch (cause) {
            setError(errorText(cause));
          }
        }
      } else if (key.backspace || key.delete) {
        setInput((value) => value.slice(0, -1));
      } else if (!key.ctrl && !key.meta) {
        setInput((value) => value + inputKey);
      }
      return;
    }

    if (mode === "properties") {
      if (key.escape) setMode("rows");
      else if (key.upArrow) setPropertyIndex((index) => Math.max(0, index - 1));
      else if (key.downArrow) setPropertyIndex((index) => Math.min(properties.length - 1, index + 1));
      else if (key.return) {
        const property = properties[propertyIndex];
        if (property) {
          setConditions(choicesFor(property));
          setConditionIndex(0);
          setMode("conditions");
        }
      }
      return;
    }

    if (mode === "conditions") {
      if (key.escape) setMode("properties");
      else if (key.upArrow) setConditionIndex((index) => Math.max(0, index - 1));
      else if (key.downArrow) setConditionIndex((index) => Math.min(conditions.length - 1, index + 1));
      else if (key.return) {
        const property = properties[propertyIndex];
        const choice = conditions[conditionIndex];
        if (!property || !choice) return;
        if (choice.label.includes("{value}")) {
          setInput("");
          setMode("filter-value");
        } else {
          setPropertyFilter(choice.condition);
          setFilterLabel(`${property.name} ${choice.label}`);
          setActiveView(null);
          setMode("rows");
        }
      }
      return;
    }

    if (mode === "views") {
      if (key.escape) setMode("rows");
      else if (key.upArrow) setViewIndex((index) => Math.max(0, index - 1));
      else if (key.downArrow) setViewIndex((index) => Math.min(views.length - 1, index + 1));
      else if (key.return) {
        const view = views[viewIndex];
        if (view) {
          setActiveView(view);
          setPropertyFilter(null);
          setFilterLabel("");
          setMode("rows");
        }
      }
    }
  }, { isActive });

  const visibleProperties = useMemo(() => {
    const names = activeSource?.propertyNames ?? [];
    const availableWidth = Math.max(20, columns - 44);
    return names.slice(0, Math.max(1, Math.floor((availableWidth + 3) / 15)));
  }, [activeSource, columns]);
  const cellWidth = Math.max(8, Math.floor(
    (Math.max(20, columns - 44) - 3 * Math.max(0, visibleProperties.length - 1)) /
    Math.max(1, visibleProperties.length),
  ));
  const visibleRows = Math.max(1, terminalRows - 9);
  const rowStart = Math.min(
    Math.max(0, selectedRow - visibleRows + 1),
    Math.max(0, visibleItems.length - visibleRows),
  );

  if (loadingSources) return <Box padding={1}><Text>Loading database…</Text></Box>;
  if (error && !activeSource) return <Box padding={1}><Text color="red">{error}</Text></Box>;
  if (!activeSource) return <Box padding={1}><Text dimColor>This database has no data sources.</Text></Box>;

  return (
    <Box flexDirection="column" padding={1}>
      <Box flexDirection="column" marginBottom={1}>
        <Text bold color="cyan">{title}</Text>
        <Text dimColor>
          {sources.length > 1 ? `Data source ${sourceIndex + 1}/${sources.length}: ${activeSource.title} · [ / ] switch · ` : ""}
          {activeView ? `View: ${activeView.name}` : filterLabel || (titleFilter ? `Title contains “${titleFilter}”` : "")}
          {sortIndex !== 0 ? ` · ${sortOptions[sortIndex]}` : ""}
          {offline ? " · Offline saved rows" : ""}
          {hasMore ? " · m load more" : ""}
        </Text>
      </Box>
      {error && <Text color="red">{error}</Text>}
      {notice && <Text color="yellow">{notice}</Text>}
      {mode === "title-filter" && <Text>Filter title: {input}<Text inverse> </Text> · Enter apply · Esc cancel</Text>}
      {mode === "new-row" && <Text>New row title: {input}<Text inverse> </Text> · Enter create · Esc cancel</Text>}
      {mode === "filter-value" && (
        <Text>Value: {input}<Text inverse> </Text> · Enter apply · Esc cancel</Text>
      )}
      {mode === "properties" && (
        <Picker title="Filter by property" items={properties.map((property) => `${property.name} (${property.type})`)} selected={propertyIndex} />
      )}
      {mode === "conditions" && (
        <Picker title={`Condition for ${properties[propertyIndex]?.name ?? "property"}`} items={conditions.map((choice) => choice.label)} selected={conditionIndex} />
      )}
      {mode === "views" && (
        <Picker title="Saved database views" items={views.map((view) => `${view.name} (${view.type})`)} selected={viewIndex} />
      )}
      {visibleProperties.length > 0 && mode === "rows" && (
        <Text bold color="yellow">
          {visibleProperties.map((name) => fitCell(name, cellWidth)).join(" │ ")}
          {activeSource.propertyNames.length > visibleProperties.length ? " │ …" : ""}
        </Text>
      )}
      {visibleItems.slice(rowStart, rowStart + visibleRows).map((row, index) => (
        <Text
          key={row.id}
          color={rowStart + index === selectedRow && mode === "rows" ? "black" : undefined}
          backgroundColor={rowStart + index === selectedRow && mode === "rows" ? "cyan" : undefined}
        >
          {visibleProperties.map((name) => {
            const property = row.properties[name];
            return fitCell(property ? formatPropertyValue(property) : "", cellWidth);
          }).join(" │ ")}
          {activeSource.propertyNames.length > visibleProperties.length ? " │ …" : ""}
        </Text>
      ))}
      {mode === "rows" && !loadingRows && visibleItems.length === 0 && (
        <Text dimColor>{items.length === 0 ? "No rows in this data source." : "No rows match this filter."}</Text>
      )}
      {loadingRows && <Text dimColor>{items.length ? "Loading rows…" : "Loading rows…"}</Text>}
      {mode === "rows" && (
        <Text dimColor>↑/↓ select · Enter open · n new · s sort · / filter · p property · v view · P clear · r reload</Text>
      )}
    </Box>
  );
}

function Picker({ title, items, selected }: { title: string; items: string[]; selected: number }) {
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Text bold>{title}</Text>
      {items.length === 0 ? <Text dimColor>No choices available.</Text> : items.map((item, index) => (
        <Text key={`${index}:${item}`} color={index === selected ? "yellow" : undefined}>
          {index === selected ? "▶ " : "  "}{item}
        </Text>
      ))}
      <Text dimColor>↑/↓ move · Enter choose · Esc cancel</Text>
    </Box>
  );
}

function choicesFor(property: FilterPropertyInfo): FilterChoice[] {
  if (property.type === "status" || property.type === "select") {
    const choices: FilterChoice[] = property.options.map((name) => ({
      label: `is ${name}`,
      condition: { property: property.name, [property.type]: { equals: name } },
    }));
    choices.push({
      label: "is empty",
      condition: { property: property.name, [property.type]: { is_empty: true } },
    });
    return choices;
  }
  if (property.type === "multi_select") {
    return [
      ...property.options.map((name) => ({
        label: `has ${name}`,
        condition: { property: property.name, multi_select: { contains: name } },
      })),
      { label: "is empty", condition: { property: property.name, multi_select: { is_empty: true } } },
    ];
  }
  if (property.type === "checkbox") {
    return [
      { label: "is checked", condition: { property: property.name, checkbox: { equals: true } } },
      { label: "is unchecked", condition: { property: property.name, checkbox: { does_not_equal: true } } },
    ];
  }
  const today = new Date();
  const dateOffset = (offset: number) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  return [
    { label: "is before today", condition: { property: property.name, date: { before: dateOffset(0) } } },
    { label: "is today", condition: { and: [
      { property: property.name, date: { on_or_after: dateOffset(0) } },
      { property: property.name, date: { before: dateOffset(1) } },
    ] } },
    { label: "is in the next 7 days", condition: { and: [
      { property: property.name, date: { on_or_after: dateOffset(0) } },
      { property: property.name, date: { before: dateOffset(7) } },
    ] } },
    { label: "is after today", condition: { property: property.name, date: { on_or_after: dateOffset(1) } } },
    { label: "is set", condition: { property: property.name, date: { is_not_empty: true } } },
    { label: "is empty", condition: { property: property.name, date: { is_empty: true } } },
  ];
}

function buildValueFilter(
  property: FilterPropertyInfo,
  input: string,
): { label: string; filter: Record<string, unknown> } {
  if (property.type === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.trim())) throw new Error("Date filters use YYYY-MM-DD");
    return { label: `is ${input}`, filter: { property: property.name, date: { equals: input.trim() } } };
  }
  const valueKey = property.type === "multi_select" ? "contains" : "equals";
  return {
    label: `${property.type === "multi_select" ? "has" : "is"} ${input}`,
    filter: { property: property.name, [property.type]: { [valueKey]: input.trim() } },
  };
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
