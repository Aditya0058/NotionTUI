import { render, Text, Box, useInput } from 'ink';
import React, { useState, useEffect } from 'react';
import { listBlockChildPages } from './notion';

interface PageItem {
    page_id: string;
    page_title: string;
}

const RootPageId = "35a65231-5955-8070-a569-c24fa7043f3b";

function App() {
    const [selected, setSelected] = useState(0);
    const [pages, setPages] = useState<PageItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [currentPageId, setCurrentPageId] = useState<string>(RootPageId);
    const [history, setHistory] = useState<string[]>([]);
    
    useEffect(()=>{
        async function fetchPages() {
            setLoading(true);
            setError(null);
            try {
                const data = await listBlockChildPages(currentPageId);
                setPages(data);
                setSelected(0);
            } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to fetch pages');
            } finally {
                setLoading(false);
            }
        }
        fetchPages()
        
    }, [currentPageId])

    useInput((input, key) => {
        if(loading) return;
        // Navigate List
        if (key.downArrow && selected < pages.length - 1) {
            setSelected(selected + 1);
        }
        if (key.upArrow && selected > 0) {
            setSelected(selected - 1);
        }

        // Open selected page
        if (key.return && pages[selected]){
            const chosenPage = pages[selected];
            setHistory((prev)=> [...prev, currentPageId]);
            setCurrentPageId(pages[selected].page_id);
        }

        if((key.escape || key.backspace) && history.length > 0) {
            const previousPageId = history[history.length - 1]
            setHistory((prev)=> prev.slice(0, -1));
            setCurrentPageId(previousPageId);
        }
    });

    return (
        <Box flexDirection="column" padding={1}>
            <Text bold>Welcome to your workspace!</Text>
            <Text color="gray">
                ArrowKeys: Move ,  Enter: Open {history.length > 0 ? ', Esc/Backspace: Back' : ''}
            </Text>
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
