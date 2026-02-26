#!/usr/bin/env node
import path from "node:path";
import { readdir, readFile, writeFile } from "node:fs/promises";

const root = process.cwd();
const outputFile = path.join(root, "themes.json");
const ignoredDirs = new Set([".git", ".github", "scripts", "node_modules"]);

function toStringOrNull(value) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length ? trimmed : null;
  }
  return null;
}

async function loadThemeManifest(dirName) {
  const manifestPath = path.join(root, dirName, "theme.json");
  let raw;
  try {
    raw = await readFile(manifestPath, "utf8");
  } catch {
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  const id = toStringOrNull(parsed.id) || dirName;
  const name = toStringOrNull(parsed.name) || id;

  return {
    id,
    name,
    description: toStringOrNull(parsed.description),
    version: toStringOrNull(parsed.version),
    minCoreVersion: toStringOrNull(parsed.minCoreVersion),
    website: toStringOrNull(parsed.website),
    developer: toStringOrNull(parsed.developer),
    distribution: toStringOrNull(parsed.distribution),
    directory: dirName,
  };
}

async function buildCatalog() {
  const entries = await readdir(root, { withFileTypes: true });
  const dirs = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => !ignoredDirs.has(name))
    .sort((a, b) => a.localeCompare(b));

  const themes = [];
  for (const dirName of dirs) {
    const manifest = await loadThemeManifest(dirName);
    if (manifest) themes.push(manifest);
  }

  themes.sort((a, b) => a.id.localeCompare(b.id));
  return themes;
}

async function main() {
  const themes = await buildCatalog();
  const payload = {
    themes,
  };
  await writeFile(outputFile, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`[generate-themes-catalog] wrote ${themes.length} themes to themes.json`);
}

main().catch((error) => {
  console.error("[generate-themes-catalog] failed", error);
  process.exit(1);
});
