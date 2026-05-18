#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const args = process.argv.slice(2);
const force = args.includes("--force");
const appPath = args.find((arg) => !arg.startsWith("--"));

if (!appPath) {
  fail("Usage: aso init ../path-to-app [--force]");
}

const appRoot = resolve(appPath);

if (!existsSync(appRoot)) {
  fail(`App project path does not exist: ${appRoot}`);
}

const asoDir = join(appRoot, "aso");
mkdirSync(asoDir, { recursive: true });

const files = [
  ["templates/app-info.example.json", "app-info.json"],
  ["templates/keyword-research.example.csv", "keyword-research.csv"],
  ["templates/metadata.en-US.example.json", "metadata.en-US.json"],
  ["templates/metadata.ru.example.json", "metadata.ru.json"]
];

const created = [];
const skipped = [];

for (const [source, target] of files) {
  const targetPath = join(asoDir, target);

  if (existsSync(targetPath) && !force) {
    skipped.push(target);
    continue;
  }

  copyFileSync(join(root, source), targetPath);
  created.push(target);
}

const readmePath = join(asoDir, "README.md");
if (!existsSync(readmePath) || force) {
  writeFileSync(readmePath, buildReadme(appRoot), "utf8");
  created.push("README.md");
} else {
  skipped.push("README.md");
}

console.log(`Initialized ASO workspace: ${asoDir}`);
if (created.length) console.log(`Created: ${created.join(", ")}`);
if (skipped.length) console.log(`Skipped existing files: ${skipped.join(", ")}`);

const projectFiles = readdirSync(appRoot);
const hasSourceInputs = projectFiles.includes("README.md") || projectFiles.includes("DESIGN.md") || projectFiles.includes("i18n") || projectFiles.includes("stitch-export");

if (hasSourceInputs) {
  console.log("Next: run `aso collect <app-project>` to create aso/source-copy.md.");
}

function buildReadme(appRoot) {
  return `# ASO Workspace

Local ASO data for:

\`${appRoot}\`

## Commands

\`\`\`bash
aso collect ..
aso validate .
aso report .
aso upload:dry .
\`\`\`

## Files

- \`app-info.json\`: product facts, audience, competitors, positioning, and locales.
- \`keyword-research.csv\`: keyword evidence with source and confidence.
- \`metadata.{locale}.json\`: App Store metadata by locale.
- \`source-copy.md\`: generated source copy from the app project.
`;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
