import { render, Text, Box, useInput } from 'ink';
import React, { useState, useEffect } from 'react';
import { listBlockChildPages } from './notion';

interface PageItem {
    page_id: string;
    page_title: string;
}

function App() {
    const [selected, setSelected] = useState(0);
    const [pages, setPages] = useState<PageItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        async function fetchPages() {
            try {
                const data = await listBlockChildPages("35a65231-5955-8070-a569-c24fa7043f3b");
                setPages(data);
            } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to fetch pages');
            } finally {
                setLoading(false);
            }
        }
        fetchPages();
    }, []);

    useInput((input, key) => {
        if (key.downArrow && selected < pages.length - 1) {
            setSelected(selected + 1);
        }
        if (key.upArrow && selected > 0) {
            setSelected(selected - 1);
        }
        
    });

    return (
        <Box flexDirection="column" padding={1}>
            <Text bold>Welcome to your workspace!</Text>

            {loading && <Text color="yellow">Loading pages...</Text>}
            
            {error && <Text color="red">Error: {error}</Text>}

            {!loading && !error && pages.length === 0 && (
                <Text color="gray">No child pages found.</Text>
            )}

            {!loading && !error && pages.length > 0 && (
                <Box flexDirection="column" marginTop={1}>
                    {pages.map((page, index) => (
                        <Text key={page.page_id} color={index === selected ? 'cyan' : undefined}>
                            {index === selected ? '> ' : '  '}
                            {page.page_title}
                        </Text>
                    ))}
                </Box>
            )}
        </Box>
    );
}

render(<App />);
