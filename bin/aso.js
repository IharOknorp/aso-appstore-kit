#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const [command, ...args] = process.argv.slice(2);

const commands = {
  init: { script: "scripts/init-project.js", args: [] },
  collect: { script: "scripts/collect-source-copy.js", args: [] },
  validate: { script: "scripts/validate-metadata.js", args: [] },
  report: { script: "scripts/generate-report.js", args: [] },
  "upload:dry": { script: "scripts/upload-appstore-metadata.js", args: ["--dry-run"] },
  upload: { script: "scripts/upload-appstore-metadata.js", args: [] }
};

if (!command || command === "help" || command === "--help" || command === "-h") {
  printHelp();
  process.exit(command ? 0 : 1);
}

const entry = commands[command];

if (!entry) {
  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exit(1);
}

const result = spawnSync(process.execPath, [join(root, entry.script), ...entry.args, ...args], {
  stdio: "inherit"
});

process.exit(result.status ?? 1);

function printHelp() {
  console.log(`Usage: aso <command> <path>

Commands:
  init         Create an aso/ workspace in an app project
  collect      Collect source copy into <app>/aso/source-copy.md
  validate     Validate metadata and keyword research
  report       Generate report.{locale}.md files
  upload:dry   Print dry-run App Store Connect upload payload
  upload       Reserved non-dry upload path

Examples:
  aso init ../path-to-app
  aso collect ../path-to-app
  aso validate ./examples/sleep-focus-timer
  aso report ./examples/sleep-focus-timer
  aso upload:dry ./examples/sleep-focus-timer`);
}
