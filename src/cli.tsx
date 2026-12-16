#!/usr/bin/env -S npx tsx
import React from 'react';
import { render } from 'ink';
import meow from 'meow';
import HomePage from './HomePage';

const cli = meow(`
  Usage
    $ notiontui
`, {
  importMeta: import.meta,
});

const command = cli.input[0];
if (command && command !== 'notiontui') {
  cli.showHelp();
  process.exit(1);
}

const { waitUntilExit } = render(<HomePage />, {
  alternateScreen: true,
  incrementalRendering: true,
  maxFps: 30,
});

// ✅ Catch render errors so the process never hangs silently
waitUntilExit().catch(error => {
  console.error('Ink render error:', error);
  process.exit(1);
});