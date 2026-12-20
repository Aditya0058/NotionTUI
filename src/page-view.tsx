// import React, { useEffect, useState } from "react";
// import { Box, Text } from "ink";
// import type { BlockObjectResponse } from "@notionhq/client";
// import { getPageBlocks } from "./notion2.js";

// interface Props {
//     pageId: string;
// }

// export function PageView({ pageId }: Props) {
//     const [loading, setLoading] = useState(true);
//     const [blocks, setBlocks] = useState<BlockObjectResponse[]>([]);
//     const [error, setError] = useState<string | null>(null);

//     useEffect(() => {
//         let cancelled = false;
//         setLoading(true);
//         setError(null);

//         getPageBlocks(pageId)
//             .then((b) => {
//                 if (!cancelled) {
//                     setBlocks(b);
//                     setLoading(false);
//                 }
//             })
//             .catch((e) => {
//                 if (!cancelled) {
//                     setError(String(e));
//                     setLoading(false);
//                 }
//             });

//         return () => {
//             cancelled = true;
//         };
//     }, [pageId]);

//     if (loading) {
//         return (
//             <Box padding={1}>
//                 <Text> Loading…</Text>
//             </Box>
//         );
//     }
//     if (error) {
//         return (
//             <Box padding={1}>
//                 <Text color="red">{error}</Text>
//             </Box>
//         );
//     }
//     if (!blocks.length) {
//         return (
//             <Box padding={1}>
//                 <Text dimColor>Empty page</Text>
//             </Box>
//         );
//     }

//     return (
//         <Box flexDirection="column" padding={1}>
//             {blocks.map((b) => (
//                 <Block key={b.id} block={b} />
//             ))}
//         </Box>
//     );
// }

// function Block({ block }: { block: BlockObjectResponse }) {
//     const text = extractText(block);

//     switch (block.type) {
//         case "heading_1":
//             return <Text bold>{text}</Text>;
//         case "heading_2":
//             return <Text bold>{text}</Text>;
//         case "heading_3":
//             return <Text bold>{text}</Text>;
//         case "paragraph":
//             return <Text>{text}</Text>;
//         case "bulleted_list_item":
//             return <Text>• {text}</Text>;
//         case "numbered_list_item":
//             return <Text>· {text}</Text>;
//         case "to_do":
//             return (
//                 <Text>
//                     {block.to_do.checked ? "[x]" : "[ ]"} {text}
//                 </Text>
//             );
//         case "code":
//             return <Text color="yellow">{text}</Text>;
//         case "quote":
//             return <Text italic>❝ {text}</Text>;
//         case "divider":
//             return <Text dimColor>────────────</Text>;
//         case "child_page":
//             return <Text color="cyan">📄 {block.child_page.title}</Text>;
//         default:
//             return null;
//     }
// }

// function extractText(block: BlockObjectResponse): string {
//     const rich = (block as any)[block.type]?.rich_text;
//     if (!Array.isArray(rich)) return "";
//     return rich.map((r: any) => r.plain_text ?? "").join("");
// }

import React, { useEffect, useState } from "react";
import { Box, Text } from "ink";
import { getPageMarkdown, type PageMarkdown } from "./notion2.js";
import { NotionMarkdown } from "./components/notion-markdown.js";
import type { PageNode } from "./notion2.js";
import { DatabaseView } from "./database-view.js";
import { splitEmbeddedDatabases } from "./embedded-databases.js";

interface Props {
  node: PageNode;
}

export function PageView({ node }: Props) {
  if (node.kind === "database") {
    return <DatabaseView databaseId={node.id} title={node.title} />;
  }
  return <PageDocumentView node={node} />;
}

function PageDocumentView({ node }: { node: PageNode }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PageMarkdown | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);

    getPageMarkdown(node.id)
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
  }, [node.id]);

  if (loading) return <Box padding={1}><Text> Loading…</Text></Box>;
  if (error) return <Box padding={1}><Text color="red">{error}</Text></Box>;
  if (!data || !data.markdown.trim()) {
    return <Box padding={1}><Text dimColor>Empty page</Text></Box>;
  }

  const parts = splitEmbeddedDatabases(data.markdown);

  return (
    <Box flexDirection="column" padding={1}>
      <Box marginBottom={1}>
        <Text bold color="cyan">{node.title}</Text>
      </Box>
      {data.truncated && (
        <Box marginBottom={1}>
          <Text color="yellow">⚠ Page truncated — content may be incomplete</Text>
        </Box>
      )}
      {data.unknownBlockIds.length > 0 && (
        <Box marginBottom={1}>
          <Text color="yellow">{data.unknownBlockIds.length} unsupported block(s) were omitted</Text>
        </Box>
      )}
      {data.warnings.map((warning, index) => (
        <Box key={`${warning.code}-${index}`} marginBottom={1}>
          <Text color="yellow">{warning.message}</Text>
        </Box>
      ))}
      {parts.map((part, index) =>
        part.type === "database" ? (
          <DatabaseView
            key={`database-${index}`}
            {...(part.idType === "data_source"
              ? { dataSourceId: part.id }
              : { databaseId: part.id })}
            title={part.title}
          />
        ) : (
          <NotionMarkdown key={`markdown-${index}`} markdown={part.content} />
        ),
      )}
    </Box>
  );
}