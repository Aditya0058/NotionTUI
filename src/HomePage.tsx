import React, { useState } from 'react';
import { Box, Text, useInput, useApp, useWindowSize } from 'ink';
import { buildWorkspaceTree } from './notion2';


interface MenuItem {
  label: string;
  hint: string;
  icon: string;
}

const MENU: MenuItem[] = [
  { icon: '🔍', label: 'Search pages & databases', hint: '⌘K' },
  { icon: '📄', label: 'New page',                 hint: 'n'  },
  { icon: '🗂 ', label: 'Recent pages',             hint: 'r'  },
  { icon: '🗃 ', label:  'Databases',                hint: 'd'  },
  { icon: '⚙ ', label: 'Settings',                  hint: ','  },
  { icon: '🚪', label: 'Quit',                      hint: 'q'  },
];

const RECENT = [
  '📄  Project Roadmap',
  '📄  Weekly Standup Notes',
  '📄  Design System v2',
  '🗃  Tasks Database',
];

export default function HomePage() {
  const { exit } = useApp();
  const { columns, rows } = useWindowSize();   // ← replaces useStdout
  const [selected, setSelected] = useState(0);

  useInput((input, key) => {
    if (key.upArrow)   setSelected(s => (s - 1 + MENU.length) % MENU.length);
    if (key.downArrow) setSelected(s => (s + 1) % MENU.length);
    if (key.return) {
      const item = MENU[selected];
      if (item.label === 'Quit') exit();
      // TODO: dispatch to your app's router/state here
    }
    if (input === 'q') exit();
  });

  // If terminal is very small, show a warning instead of breaking the layout
  if (rows < 18 || columns < 60) {
    return (
      <Box flexDirection="column" alignItems="center" justifyContent="center">
        <Text color="yellow">Terminal too small</Text>
        <Text dimColor>Need at least 60×18</Text>
      </Box>
    );
  }


  return (
    <Box
      flexDirection="column"
      width={columns}
      height={rows}
      paddingX={2}
      paddingY={1}
    >
      {/* ── Header ─────────────────────────────────────────── */}
      <Box flexDirection="column" alignItems="center" marginBottom={1}>
        <Text bold color="white">
          {'  ███╗   ██╗ ██████╗ ████████╗██╗ ██████╗ ███╗   ██╗'}
        </Text>
        <Text bold color="white">
          {'  ████╗  ██║██╔═══██╗╚══██╔══╝██║██╔═══██╗████╗  ██║'}
        </Text>
        <Text bold color="white">
          {'  ██╔██╗ ██║██║   ██║   ██║   ██║██║   ██║██╔██╗ ██║'}
        </Text>
        <Text bold color="white">
          {'  ██║╚██╗██║██║   ██║   ██║   ██║██║   ██║██║╚██╗██║'}
        </Text>
        <Text bold color="white">
          {'  ██║ ╚████║╚██████╔╝   ██║   ██║╚██████╔╝██║ ╚████║'}
        </Text>
        <Text bold color="white">
          {'  ╚═╝  ╚═══╝ ╚═════╝    ╚═╝   ╚═╝ ╚═════╝ ╚═╝  ╚═══╝'}
        </Text>
        <Text dimColor>Notion in your terminal</Text>
      </Box>

      {/* ── Body: menu + recent sidebar ────────────────────── */}
      <Box flexGrow={1} flexDirection="row" gap={2}>
        {/* Menu */}
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor="gray"
          paddingX={1}
          width={Math.max(34, Math.floor(columns * 0.45))}
        >
          <Text bold color="cyan">  Menu</Text>
          <Text dimColor>{'─'.repeat(Math.max(30, Math.floor(columns * 0.45) - 4))}</Text>
          {MENU.map((item, i) => {
            const active = i === selected;
            return (
              <Box key={item.label}>
                <Text color={active ? 'black' : 'white'} backgroundColor={active ? 'cyan' : undefined}>
                  {active ? '▶ ' : '  '}
                  {item.icon}  {item.label}
                </Text>
                {active && <Text dimColor>{' '.repeat(Math.max(1, 32 - item.label.length))}{item.hint}</Text>}
              </Box>
            );
          })}
        </Box>

        {/* Recent pages */}
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor="gray"
          paddingX={1}
          flexGrow={1}
        >
          <Text bold color="cyan">  Recent</Text>
          <Text dimColor>{'─'.repeat(Math.max(20, columns - Math.floor(columns * 0.45) - 12))}</Text>
          {RECENT.map((line) => (
            <Text key={line}>{line}</Text>
          ))}
        </Box>
      </Box>

      {/* ── Footer ─────────────────────────────────────────── */}
      <Box marginTop={1} justifyContent="space-between">
        <Text dimColor>↑/↓ navigate   ⏎ select   q quit</Text>
        <Text dimColor>{new Date().toLocaleDateString()}</Text>
      </Box>
    </Box>
  );
}