#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const appPath = args.find((arg) => !arg.startsWith("--"));

if (!appPath) {
  fail("Usage: npm run upload:dry -- ./examples/sleep-focus-timer");
}

const root = resolve(appPath);
const configPath = resolve(process.env.ASO_CONFIG_PATH || "config.json");
const fallbackConfigPath = resolve("config.example.json");
const config = readOptionalJson(configPath) || readOptionalJson(fallbackConfigPath);

if (!config) {
  fail("Missing config.json or config.example.json");
}

const requiredConfig = ["appAppleId", "keyId", "issuerId", "apiKeyPath"];
const missingConfig = requiredConfig.filter((field) => !config[field]);

if (missingConfig.length) {
  fail(`Missing App Store Connect config fields: ${missingConfig.join(", ")}`);
}

const metadataFiles = readdirSync(root)
  .filter((file) => /^metadata\..+\.json$/.test(file))
  .sort();

if (metadataFiles.length === 0) {
  fail(`No metadata.{locale}.json files found in ${root}`);
}

const payload = {
  appAppleId: config.appAppleId,
  keyId: config.keyId,
  issuerId: config.issuerId,
  apiKeyPath: config.apiKeyPath,
  locales: metadataFiles.map((file) => readJson(join(root, file)))
};

if (dryRun || config.dryRun !== false) {
  console.log("Dry run: no network calls will be made.");
  console.log(JSON.stringify(redactPayload(payload), null, 2));
  process.exit(0);
}

fail("Real App Store Connect uploads are not implemented yet. Add a safe network client behind this explicit non-dry-run path.");

function redactPayload(payload) {
  return {
    ...payload,
    issuerId: redact(payload.issuerId),
    apiKeyPath: payload.apiKeyPath,
    locales: payload.locales.map((metadata) => ({
      locale: metadata.locale,
      name: metadata.name,
      subtitle: metadata.subtitle,
      keywordsLength: (metadata.keywords || "").length,
      promotionalTextLength: (metadata.promotionalText || "").length,
      descriptionLength: (metadata.description || "").length,
      whatsNewLength: (metadata.whatsNew || "").length
    }))
  };
}

function redact(value) {
  const text = String(value || "");
  if (text.length <= 8) return "***";
  return `${text.slice(0, 4)}...${text.slice(-4)}`;
}

function readOptionalJson(file) {
  if (!existsSync(file)) return null;
  return readJson(file);
}

function readJson(file) {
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
