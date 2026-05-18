#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";

const appPath = process.argv[2];

if (!appPath) {
  fail("Usage: npm run collect -- ../path-to-app");
}

const root = resolve(appPath);

if (!existsSync(root)) {
  fail(`App project path does not exist: ${root}`);
}

const sections = [];

addMarkdownFile("README.md", "README");
addMarkdownFile("DESIGN.md", "Design");
addI18nFiles();
addHtmlFiles();

const outputDir = join(root, "aso");
mkdirSync(outputDir, { recursive: true });

const output = [
  `# Source Copy`,
  ``,
  `Generated from: ${root}`,
  `Generated at: ${new Date().toISOString()}`,
  ``,
  ...sections
].join("\n");

const outputPath = join(outputDir, "source-copy.md");
writeFileSync(outputPath, output, "utf8");

console.log(`Created ${outputPath}`);

function addMarkdownFile(relativePath, title) {
  const file = join(root, relativePath);
  if (!existsSync(file)) return;
  const text = readFileSync(file, "utf8");
  sections.push(`## ${title}`, "", cleanMarkdown(text), "");
}

function addI18nFiles() {
  const dir = join(root, "i18n");
  if (!existsSync(dir)) return;

  const files = readdirSync(dir)
    .filter((file) => extname(file) === ".json")
    .sort();

  for (const file of files) {
    const fullPath = join(dir, file);
    const json = JSON.parse(readFileSync(fullPath, "utf8"));
    const strings = [];
    collectStrings(json, strings);

    sections.push(
      `## i18n/${file}`,
      "",
      ...unique(strings).map((value) => `- ${value}`),
      ""
    );
  }
}

function addHtmlFiles() {
  const dir = join(root, "stitch-export", "html");
  if (!existsSync(dir)) return;

  const files = readdirSync(dir)
    .filter((file) => extname(file) === ".html")
    .sort();

  for (const file of files) {
    const html = readFileSync(join(dir, file), "utf8");
    const title = extractTitle(html) || basename(file, ".html");
    const text = extractHtmlText(html);
    const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);

    sections.push(
      `## Screen: ${title}`,
      "",
      ...unique(lines).map((line) => `- ${line}`),
      ""
    );
  }
}

function collectStrings(value, output) {
  if (typeof value === "string") {
    const text = value.trim();
    if (isUsefulText(text)) output.push(text);
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, output);
    return;
  }

  if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, output);
  }
}

function cleanMarkdown(text) {
  return text
    .replace(/```[\s\S]*?```/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => isUsefulText(line))
    .join("\n");
}

function extractTitle(html) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match ? decodeEntities(match[1].trim()) : "";
}

function extractHtmlText(html) {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, "\n")
      .replace(/\n{2,}/g, "\n")
  );
}

function decodeEntities(text) {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function isUsefulText(text) {
  if (!text) return false;
  if (text.length < 2) return false;
  if (/^[{}[\],:;]+$/.test(text)) return false;
  return true;
}

function unique(values) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
