import { render, Text, Box, useInput } from 'ink';
import React, { useState, useEffect } from 'react';
import { getPageMarkdown } from './notion';

interface PageItem {
    page_id: string;
    page_title: string;
}

const RootPageId = "35a65231-5955-8070-a569-c24fa7043f3b";

function App() {
    const [selected, setSelected] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [content, setContent] = useState<string>("");
    useEffect(()=>{
        async function fetchPages() {
            setLoading(true);
            setError(null);
            try {
                const data = (await getPageMarkdown(RootPageId)).markdown;
                setContent(data);
                console.log(content);
                
            } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to fetch pages');
            } finally {
                setLoading(false);
            }
        }
        fetchPages();

    }, []);
    
        

    return (
        <Box flexDirection="column" padding={1}>
            <Text bold>Welcome to your workspace!</Text>
            
            {/* {loading && <Text color="yellow">Loading pages...</Text>} */}
            
            {error && <Text color="red">Error: {error}</Text>}


            {!loading && !error && (
                <Box flexDirection="column" marginTop={1}>
                    <Text>
                        {content}
                    </Text>
                </Box>
            )}
            {/* {content} */}
        </Box>
    );
}

render(<App />);
