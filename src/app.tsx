import { Box, Text, useApp, useInput, useWindowSize } from "ink";
import React, { useState, useEffect } from 'react';
import { buildWorkspaceTree, type ParentNode } from "./notion2.js";
import { Sidebar } from "./sidebar.js";
import { PageView } from "./page-view.js";

export function App() {
    const { exit } = useApp();
    const { rows } = useWindowSize();

    const [tree, setTree] = useState<ParentNode | null>(null);
    const [openPageId, setOpenPageId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    useInput((input) => {
        if (input === "q") exit();
    });

    useEffect(() => {
        buildWorkspaceTree()
            .then(setTree)
            .catch((e) => {
                setError(e instanceof Error ? e.message : String(e));
            });
    }, []);

    if (error) {
        return (
            <Box flexDirection="column" padding={1}>
                <Text color="red">Failed to load workspace: {error}</Text>
                <Text dimColor>Check NOTION_API_KEY and your integration's page access.</Text>
            </Box>
        );
    }

    if (!tree) {
        return (
            <Box padding={1}>
                <Text>Loading workspace…</Text>
            </Box>
        );
    }

    return (
        <Box flexDirection="row" height={rows}>
            <Box width={36} borderStyle="single" borderColor="gray" flexShrink={0}>
                <Sidebar tree={tree} onOpen={setOpenPageId} />
            </Box>
            <Box flexGrow={1} borderStyle="single" borderColor="gray">
                {openPageId ? (
                    <PageView pageId={openPageId} />
                ) : (
                    <Box padding={1}>
                        <Text dimColor>↑↓ move ||  → expand ||  'Enter' open</Text>
                    </Box>
                )}
            </Box>
        </Box>

    )

}