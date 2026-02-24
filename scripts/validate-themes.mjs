import { readdir, readFile, stat, access } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const IGNORE = new Set([".git", ".github", "node_modules", "scripts"]);

const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}

function warn(msg) {
  warnings.push(msg);
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function listThemeDirs() {
  const entries = await readdir(ROOT, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && !IGNORE.has(entry.name))
    .map((entry) => entry.name)
    .sort();
}

function isSemverish(value) {
  return /^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(value);
}

function isCoreRange(value) {
  return /^\d+\.\d+\.(?:x|\d+)(?:[-+][A-Za-z0-9.-]+)?$/.test(value);
}

async function validateTheme(themeDir) {
  const abs = path.join(ROOT, themeDir);
  const themeJsonPath = path.join(abs, "theme.json");

  if (!(await exists(themeJsonPath))) {
    fail(`${themeDir}: missing theme.json`);
    return;
  }

  let manifest;
  try {
    manifest = JSON.parse(await readFile(themeJsonPath, "utf8"));
  } catch (error) {
    fail(`${themeDir}: invalid JSON in theme.json (${error.message})`);
    return;
  }

  const requiredStrings = ["id", "name", "description", "version", "minCoreVersion"];
  for (const key of requiredStrings) {
    const value = manifest[key];
    if (typeof value !== "string" || !value.trim()) {
      fail(`${themeDir}: theme.json missing required string '${key}'`);
    }
  }

  if (manifest.id && manifest.id !== themeDir) {
    fail(`${themeDir}: theme.json id '${manifest.id}' must match folder name '${themeDir}'`);
  }

  if (typeof manifest.version === "string" && !isSemverish(manifest.version)) {
    fail(`${themeDir}: version '${manifest.version}' must be semver-like (e.g. 0.2.2 or 0.2.2-1)`);
  }

  if (typeof manifest.minCoreVersion === "string" && !isCoreRange(manifest.minCoreVersion)) {
    fail(`${themeDir}: minCoreVersion '${manifest.minCoreVersion}' must look like 0.2.x or 0.2.3`);
  }

  const templatesDir = path.join(abs, "templates");
  if (!(await exists(templatesDir))) {
    fail(`${themeDir}: missing templates/ directory`);
    return;
  }

  const templateEntries = (await readdir(templatesDir, { withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);

  const has = (name) => templateEntries.includes(name);

  if (!has("index.html")) {
    fail(`${themeDir}: missing templates/index.html`);
  }

  const homeTemplate = manifest?.templates?.home;
  if (typeof homeTemplate === "string" && homeTemplate.trim()) {
    if (!has(homeTemplate.trim())) {
      fail(`${themeDir}: templates.home points to missing file '${homeTemplate}'`);
    }
  } else if (!has("home.html")) {
    fail(`${themeDir}: missing templates/home.html (or templates.home in theme.json)`);
  }

  if (!(has("single.html") || has("post.html"))) {
    fail(`${themeDir}: missing single template. Add templates/single.html (or legacy templates/post.html)`);
  }

  if (!(has("archive.html") || has("posts.html"))) {
    fail(`${themeDir}: missing archive template. Add templates/archive.html (or legacy templates/posts.html)`);
  }

  if (!(has("taxonomy.html") || has("taxonomy-category.html") || has("tax_category_documentation.html"))) {
    fail(`${themeDir}: missing taxonomy template. Add taxonomy.html or taxonomy-category.html (legacy tax_category_documentation.html allowed)`);
  }

  if (!has("404.html")) {
    warn(`${themeDir}: missing templates/404.html (recommended)`);
  }

  const thumbnailPath = path.join(abs, "thumbnail.png");
  if (!(await exists(thumbnailPath))) {
    warn(`${themeDir}: missing thumbnail.png (recommended)`);
  }

  const styles = Array.isArray(manifest?.assets?.styles) ? manifest.assets.styles : [];
  const scripts = Array.isArray(manifest?.assets?.scripts) ? manifest.assets.scripts : [];

  for (const rel of [...styles, ...scripts]) {
    if (typeof rel !== "string" || !rel.trim()) {
      fail(`${themeDir}: assets entry must be a non-empty string`);
      continue;
    }
    const normalized = rel.replace(/^\/+/, "");
    const directPath = path.join(abs, normalized);
    const assetsPath = path.join(abs, "assets", normalized.replace(/^assets\//, ""));
    if (!(await exists(directPath)) && !(await exists(assetsPath))) {
      fail(`${themeDir}: missing asset referenced in theme.json -> '${rel}'`);
    }
  }

  const dsStore = path.join(abs, ".DS_Store");
  if (await exists(dsStore)) {
    fail(`${themeDir}: contains .DS_Store (remove before commit)`);
  }
}

async function main() {
  const themeDirs = await listThemeDirs();
  if (!themeDirs.length) {
    fail("no theme directories found in repository root");
  }

  for (const dir of themeDirs) {
    const info = await stat(path.join(ROOT, dir));
    if (!info.isDirectory()) continue;
    await validateTheme(dir);
  }

  if (warnings.length) {
    console.log("Warnings:");
    for (const msg of warnings) console.log(`- ${msg}`);
  }

  if (errors.length) {
    console.error("Validation failed:");
    for (const msg of errors) console.error(`- ${msg}`);
    process.exit(1);
  }

  console.log(`Theme validation passed for ${themeDirs.length} theme(s).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
