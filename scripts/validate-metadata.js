#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const appPath = process.argv[2];

if (!appPath) {
  fail("Usage: npm run validate -- ./examples/sleep-focus-timer");
}

const root = resolve(appPath);
const appInfoPath = join(root, "app-info.json");
const issues = [];

if (!existsSync(appInfoPath)) {
  fail(`Missing app-info.json in ${root}`);
}

const appInfo = readJson(appInfoPath);
const metadataFiles = readdirSync(root)
  .filter((file) => /^metadata\..+\.json$/.test(file))
  .sort();
const keywordResearchPath = join(root, "keyword-research.csv");

const presentLocales = new Set();

for (const file of metadataFiles) {
  const fullPath = join(root, file);
  const metadata = readJson(fullPath);
  const locale = metadata.locale || file.replace(/^metadata\./, "").replace(/\.json$/, "");
  presentLocales.add(locale);
  validateMetadata(metadata, file);
}

for (const locale of appInfo.locales || []) {
  if (!presentLocales.has(locale)) {
    issues.push(error("required_locale", `Missing metadata file for required locale: ${locale}`));
  }
}

if (existsSync(keywordResearchPath)) {
  validateKeywordResearch(readFileSync(keywordResearchPath, "utf8"));
} else {
  issues.push(warning("keyword_research", "Missing keyword-research.csv; keyword confidence cannot be audited"));
}

if (metadataFiles.length === 0) {
  issues.push(error("metadata", "No metadata.{locale}.json files found"));
}

const errors = issues.filter((issue) => issue.level === "error");
const warnings = issues.filter((issue) => issue.level === "warning");

for (const issue of issues) {
  console.log(`${issue.level.toUpperCase()} ${issue.code}: ${issue.message}`);
}

if (issues.length === 0) {
  console.log("Metadata validation passed.");
}

if (warnings.length > 0) {
  console.log(`Warnings: ${warnings.length}`);
}

if (errors.length > 0) {
  console.log(`Errors: ${errors.length}`);
  process.exit(1);
}

function validateMetadata(metadata, file) {
  const required = ["locale", "name", "subtitle", "keywords", "promotionalText", "description", "whatsNew"];

  for (const field of required) {
    if (typeof metadata[field] !== "string" || metadata[field].trim() === "") {
      issues.push(error(file, `Missing required string field: ${field}`));
    }
  }

  checkLimit(file, metadata, "name", 30);
  checkLimit(file, metadata, "subtitle", 30);
  checkLimit(file, metadata, "keywords", 100);
  checkLimit(file, metadata, "promotionalText", 170);
  checkLimit(file, metadata, "description", 4000);
  checkLimit(file, metadata, "whatsNew", 4000);
  checkUrl(file, metadata, "privacyUrl");
  checkUrl(file, metadata, "supportUrl");
  checkDuplicateKeywords(file, metadata.keywords || "");
}

function checkLimit(file, metadata, field, limit) {
  const value = metadata[field] || "";
  if (value.length > limit) {
    issues.push(error(file, `${field} is ${value.length} chars; limit is ${limit}`));
  }
}

function checkUrl(file, metadata, field) {
  const value = metadata[field];
  if (!value) return;

  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) {
      issues.push(error(file, `${field} must use http or https: ${value}`));
    }
  } catch {
    issues.push(error(file, `${field} is not a valid URL: ${value}`));
  }
}

function checkDuplicateKeywords(file, keywords) {
  const terms = keywords
    .split(",")
    .map((term) => term.trim().toLocaleLowerCase())
    .filter(Boolean);

  const seen = new Set();
  const duplicates = new Set();

  for (const term of terms) {
    if (seen.has(term)) duplicates.add(term);
    seen.add(term);
  }

  if (duplicates.size > 0) {
    issues.push(warning(file, `Duplicate exact keyword terms: ${[...duplicates].join(", ")}`));
  }
}

function validateKeywordResearch(text) {
  const allowedSources = new Set([
    "app_copy",
    "competitor_title",
    "competitor_subtitle",
    "competitor_description",
    "review_language",
    "app_store_autocomplete",
    "apple_search_ads",
    "manual"
  ]);
  const allowedConfidence = new Set(["hypothesis", "evidence-based", "data-backed"]);
  const evidenceSources = new Set([
    "competitor_title",
    "competitor_subtitle",
    "competitor_description",
    "review_language",
    "app_store_autocomplete"
  ]);
  const rows = parseCsv(text);

  for (const [index, row] of rows.entries()) {
    const rowNumber = index + 2;

    for (const field of ["keyword", "locale", "intent", "source", "confidence"]) {
      if (!row[field]) {
        issues.push(error("keyword_research", `Row ${rowNumber} missing required field: ${field}`));
      }
    }

    if (row.source && !allowedSources.has(row.source)) {
      issues.push(error("keyword_research", `Row ${rowNumber} has unsupported source: ${row.source}`));
    }

    if (row.confidence && !allowedConfidence.has(row.confidence)) {
      issues.push(error("keyword_research", `Row ${rowNumber} has unsupported confidence: ${row.confidence}`));
    }

    if (row.source === "apple_search_ads" && row.confidence !== "data-backed") {
      issues.push(warning("keyword_research", `Row ${rowNumber} uses apple_search_ads and should usually be data-backed`));
    }

    if (evidenceSources.has(row.source) && row.confidence === "hypothesis") {
      issues.push(warning("keyword_research", `Row ${rowNumber} has external evidence source but hypothesis confidence`));
    }

    if (["app_copy", "manual"].includes(row.source) && row.confidence === "data-backed") {
      issues.push(warning("keyword_research", `Row ${rowNumber} marks ${row.source} as data-backed without a data source`));
    }
  }
}

function parseCsv(text) {
  const rows = parseCsvRows(text);
  const headers = rows.shift();
  if (!headers) return [];

  return rows
    .filter((row) => row.some(Boolean))
    .map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] || ""])));
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && quoted && next === '"') {
      value += '"';
      index++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index++;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }

  return rows;
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(`Cannot parse JSON ${file}: ${error.message}`);
  }
}

function error(code, message) {
  return { level: "error", code, message };
}

function warning(code, message) {
  return { level: "warning", code, message };
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
