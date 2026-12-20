#!/usr/bin/env node

import { render } from "ink";
import React from "react";
import { App } from "./app.js";

const { waitUntilExit } = render(<App />, {
  alternateScreen: true,
  incrementalRendering: true,
  maxFps: 30,
});

waitUntilExit().catch((error) => {
  console.error("Ink render error:", error);
  process.exitCode = 1;
});