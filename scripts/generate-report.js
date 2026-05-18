#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const appPath = process.argv[2];

if (!appPath) {
  fail("Usage: npm run report -- ./examples/sleep-focus-timer");
}

const root = resolve(appPath);
const appInfo = readJson(join(root, "app-info.json"));
const keywordRows = parseCsv(readFileSync(join(root, "keyword-research.csv"), "utf8"));
const metadataFiles = readdirSync(root).filter((file) => /^metadata\..+\.json$/.test(file)).sort();

for (const file of metadataFiles) {
  const metadata = readJson(join(root, file));
  const locale = metadata.locale || file.replace(/^metadata\./, "").replace(/\.json$/, "");
  const localeRows = keywordRows.filter((row) => row.locale === locale);
  const report = buildReport(appInfo, metadata, localeRows);
  const outputPath = join(root, `report.${locale}.md`);
  writeFileSync(outputPath, report, "utf8");
  console.log(`Created ${outputPath}`);
}

function buildReport(appInfo, metadata, rows) {
  const selected = rows.filter((row) => isCovered(row.keyword, metadata));
  const rejected = rows.filter((row) => !isCovered(row.keyword, metadata));
  const competitorRows = rows.filter((row) => row.competitor);
  const overallConfidence = getOverallConfidence(selected);

  return [
    `# ASO Report: ${appInfo.appName} / ${metadata.locale}`,
    "",
    `## Confidence Level`,
    "",
    `Overall: ${overallConfidence}`,
    "",
    `## Selected Keywords`,
    "",
    table(
      ["Keyword", "Intent", "Source", "Confidence", "Notes"],
      selected.map((row) => [row.keyword, row.intent, row.source, row.confidence || inferredConfidence(row.source), row.notes])
    ),
    "",
    `## Rejected Keywords`,
    "",
    rejected.length
      ? table(["Keyword", "Reason"], rejected.map((row) => [row.keyword, "Not covered in current metadata fields"]))
      : "No rejected researched keywords.",
    "",
    `## Keyword Coverage By Field`,
    "",
    coverageList(rows, metadata).join("\n"),
    "",
    `## Competitor Evidence`,
    "",
    competitorRows.length
      ? competitorRows.map((row) => `- ${row.competitor}: ${row.keyword} (${row.source}, ${row.confidence})`).join("\n")
      : "- No competitor evidence provided.",
    "",
    `## Risks`,
    "",
    risks(rows, metadata).join("\n"),
    "",
    `## Next Experiments`,
    "",
    nextExperiments(rows).join("\n"),
    ""
  ].join("\n");
}

function isCovered(keyword, metadata) {
  const needle = normalize(keyword);
  const fields = ["name", "subtitle", "keywords", "promotionalText", "description"];
  return fields.some((field) => normalize(metadata[field] || "").includes(needle));
}

function coverageList(rows, metadata) {
  const fields = ["name", "subtitle", "keywords", "promotionalText", "description"];
  return fields.map((field) => {
    const covered = rows
      .filter((row) => normalize(metadata[field] || "").includes(normalize(row.keyword)))
      .map((row) => row.keyword);

    return `- \`${field}\`: ${covered.length ? covered.join(", ") : "no researched keyword coverage"}`;
  });
}

function risks(rows, metadata) {
  const output = [];
  const hypotheses = rows.filter((row) => (row.confidence || inferredConfidence(row.source)) === "hypothesis");
  const broadManual = rows.filter((row) => row.source === "manual" && !isCovered(row.keyword, metadata));

  if (hypotheses.length) {
    output.push(`- ${hypotheses.length} keywords are hypotheses and need external validation.`);
  }

  if (broadManual.length) {
    output.push(`- Some manual terms are not covered and may be weak fit: ${broadManual.map((row) => row.keyword).join(", ")}.`);
  }

  if (!rows.some((row) => row.confidence === "data-backed")) {
    output.push("- No Apple Search Ads or App Store Connect keyword data was provided; do not infer search volume.");
  }

  return output.length ? output : ["- No major risks found in the supplied data."];
}

function nextExperiments(rows) {
  const hypotheses = rows.filter((row) => (row.confidence || inferredConfidence(row.source)) === "hypothesis");
  const experiments = hypotheses.slice(0, 5).map((row) => `- Validate \`${row.keyword}\` with App Store autocomplete, review language, or Apple Search Ads.`);

  if (!rows.some((row) => row.source === "apple_search_ads")) {
    experiments.push("- Add Apple Search Ads keyword results if available and mark matching terms as data-backed.");
  }

  return experiments.length ? experiments : ["- Continue monitoring metadata performance by locale."];
}

function getOverallConfidence(rows) {
  if (rows.some((row) => row.confidence === "data-backed")) return "data-backed";
  if (rows.some((row) => row.confidence === "evidence-based")) return "evidence-based";
  return "hypothesis";
}

function inferredConfidence(source) {
  if (["apple_search_ads"].includes(source)) return "data-backed";
  if (["competitor_title", "competitor_subtitle", "competitor_description", "review_language", "app_store_autocomplete"].includes(source)) {
    return "evidence-based";
  }
  return "hypothesis";
}

function normalize(value) {
  return String(value).trim().toLocaleLowerCase();
}

function table(headers, rows) {
  if (!rows.length) return "No rows.";
  const escape = (value) => String(value || "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(escape).join(" | ")} |`)
  ].join("\n");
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
  if (!existsSync(file)) fail(`Missing file: ${file}`);
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(`Cannot parse JSON ${file}: ${error.message}`);
  }
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
