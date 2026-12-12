import {render, Text, Box} from 'ink';
import React from 'react';

function App(){
    return (
        <Box flexDirection='column' padding={1}>
            <Text>
                Notion TUI
            </Text>
            <Text>Welcome to your workspace!</Text>
        </Box>
    );
}

render(<App />);
