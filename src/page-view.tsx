import React, { useEffect, useState } from "react";
import { Box, Text } from "ink";
import { getPageMarkdown, type PageMarkdown } from "./notion2.js";
import { NotionMarkdown } from "./components/notion-markdown.js";

interface Props {
  pageId: string;
}

export function PageView({ pageId }: Props) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PageMarkdown | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);

    getPageMarkdown(pageId)
      .then((md) => {
        if (!cancelled) {
          setData(md);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(String(e));
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pageId]);

  if (loading) return <Box padding={1}><Text> Loading…</Text></Box>;
  if (error) return <Box padding={1}><Text color="red">{error}</Text></Box>;
  if (!data || !data.markdown.trim()) {
    return <Box padding={1}><Text dimColor>Empty page</Text></Box>;
  }

  return (
    <Box flexDirection="column" padding={1}>
      {data.truncated && (
        <Box marginBottom={1}>
          <Text color="yellow">⚠ Page truncated — content may be incomplete</Text>
        </Box>
      )}
      <NotionMarkdown markdown={data.markdown} />
    </Box>
  );
}