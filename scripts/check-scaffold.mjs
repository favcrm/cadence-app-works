import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, relative as relativePath, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { validateAppStoragePackage, validateWorksStorage } from "./app-storage.mjs";

// Offline package validation for the installable `works` bundle, plus syntax
// checks for the dev-only reference tools. This does not replace
// `cadence app check app`, which is the host's authoritative validator.

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const bundle = join(root, "app");

const fail = (message) => {
  console.error(`package check: ${message}`);
  process.exit(1);
};

const read = (relative) => readFileSync(join(root, relative), "utf8");

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

// 1. Bundle shape: every shipped file must exist and the layout must be the
//    one the host installs.
const bundleFiles = walk(bundle).map((full) => relativePath(root, full).split(sep).join("/"));
const requiredBundle = [
  "app/app.md",
  "app/skills/works-operator/skill.json",
  "app/skills/works-operator/SKILL.md",
  "app/workflows/document-draft.md",
  "app/screens/works/screens.json",
  "app/screens/works/runtime.js",
  "app/screens/works/client.js",
  "app/screens/works/works.css",
  "app/app-chat.json",
  "app/assets/works.svg",
  "app/app-storage.json",
  "app/storage/001-documents.json",
];
for (const relative of requiredBundle) {
  if (!bundleFiles.includes(relative)) fail(`bundle is missing ${relative}`);
}

// 2. Manifest: a real installable app, not a placeholder.
const manifest = read("app/app.md");
const frontmatter = manifest.match(/^---\r?\n([\s\S]*?)\r?\n---/);
if (!frontmatter) fail("app/app.md has no frontmatter");
const fields = frontmatter[1];
if (!/^app:\s*works\s*$/m.test(fields)) fail("app/app.md app is not works");
if (!/^title:\s*Works\s*$/m.test(fields)) fail("app/app.md title is not Works");
if (!/^version:\s*'\d+\.\d+\.\d+'\s*$/m.test(fields)) fail("app/app.md version is not semver");
for (const requirement of [
  "app-screens: [1]",
  "screen-records: [1]",
  "screen-startup: [1]",
  "app-storage: [1]",
]) {
  if (!fields.includes(requirement)) fail(`app/app.md does not require ${requirement}`);
}

// 3. Workflow: must declare the same workflow the bundle ships.
const workflow = read("app/workflows/document-draft.md");
if (!/^---\r?\n[\s\S]*?\r?\n---/.test(workflow)) fail("document-draft.md has no frontmatter");
if (!/^## Draft text: \{\{title\}\}$/m.test(workflow)) fail("document-draft.md has no draft step");
if (!/^## Review draft text: \{\{title\}\}$/m.test(workflow)) fail("document-draft.md has no review step");
if (/works\.(create|patch|trash|restore|request_review|review|export)/.test(workflow)) {
  fail("document-draft.md names a Works mutation");
}

// 3b. Operator skill: bundled manifest, frontmatter, size cap, and agent verb boundary.
const operatorManifest = JSON.parse(read("app/skills/works-operator/skill.json"));
if (operatorManifest.schema !== 1 || operatorManifest.name !== "works-operator") {
  fail("works-operator/skill.json must declare schema 1 and name works-operator");
}
if (
  !Array.isArray(operatorManifest.files) ||
  !operatorManifest.files.includes("SKILL.md") ||
  operatorManifest.files.some(
    (entry) => typeof entry !== "string" || !existsSync(join(bundle, "skills/works-operator", entry)),
  )
) {
  fail("works-operator/skill.json must list existing files including SKILL.md");
}
const operatorSkill = read("app/skills/works-operator/SKILL.md");
if (Buffer.byteLength(operatorSkill, "utf8") > 32_768) {
  fail("works-operator/SKILL.md exceeds 32 KiB limit");
}
const skillFrontmatter = operatorSkill.match(/^---\r?\n([\s\S]*?)\r?\n---/);
if (!skillFrontmatter) fail("works-operator/SKILL.md has no frontmatter");
if (!/^name:\s*works-operator\s*$/m.test(skillFrontmatter[1])) {
  fail("works-operator/SKILL.md name is not works-operator");
}
if (!/^description:\s*\S+/m.test(skillFrontmatter[1])) {
  fail("works-operator/SKILL.md has no description");
}
for (const expectedVerb of [
  "works.query",
  "works.get",
  "works.create",
  "works.patch",
  "works.import_attachment",
  "works.import_file",
  "works.export_file",
  "canvas_open",
]) {
  if (!operatorSkill.includes(expectedVerb)) {
    fail(`works-operator/SKILL.md does not document ${expectedVerb}`);
  }
}
for (const disallowedVerb of ["works.review", "works.request_review", "works.export"]) {
  const line = operatorSkill
    .split(/\r?\n/)
    .find((entry) => new RegExp(`\\b${disallowedVerb.replace(".", "\\.")}\\b`).test(entry));
  if (!line || !/\bNever\b/i.test(line)) {
    fail(`works-operator/SKILL.md must forbid ${disallowedVerb}`);
  }
}

// 4. Screen: declares only host operations and matching asset digests.
const screens = JSON.parse(read("app/screens/works/screens.json"));
if (screens.contract !== "app-screens/v2") fail("screens contract is not app-screens/v2");
if (screens.host_contract !== "screen-records.v1") fail("screens host_contract is not screen-records.v1");
const operations = [
  "works.query",
  "works.get",
  "works.create",
  "works.patch",
  "works.trash",
  "works.restore",
  "works.request_review",
  "screen.route.patch",
  "works.review",
  "works.export",
];
if (JSON.stringify([...screens.operations].sort()) !== JSON.stringify([...operations].sort())) {
  fail("screens operations do not match the declared Works and route operations");
}
if (JSON.stringify(screens.may) !== JSON.stringify(["records.call", "records.slot"])) {
  fail("screens may is not records.call and records.slot");
}
for (const asset of screens.assets) {
  const bytes = readFileSync(join(bundle, "screens/works", asset.name));
  const digest = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
  if (asset.sha256 !== digest) fail(`${asset.name} sha256 does not match its bytes`);
  if (asset.size !== bytes.length) fail(`${asset.name} size does not match its bytes`);
}

// 5. Package-owned storage: descriptor, raw-byte migration checksums and the
//     Works content boundary. The host's app-storage validator remains the
//     authority for keyword admission and execution.
const storage = validateAppStoragePackage(bundle);
if (storage.descriptor?.app !== screens.app) {
  fail("app-storage app does not match the screen app");
}
for (const error of [...storage.errors, ...validateWorksStorage(storage)]) {
  fail(`app-storage: ${error}`);
}

// 6. Shipped bytes: no localhost, reference host, fixture or actor picker.
const forbiddenInBundle = [
  /localhost|127\.0\.0\.1/,
  /reference host|fixture|\.data\//i,
  /\bactor\b/i,
  /src\/host|dev\/write|works-write/,
];
// The built client bundles the vendored app-kit, whose parent-origin guard
// accepts a `*.localhost` host. That one validator expression is the only
// permitted `localhost`; any other occurrence in shipped bytes still fails.
const appKitHostGuard = /\.at\(-1\)===`localhost`/;
for (const relative of bundleFiles) {
  if (!/\.(md|json|js|css|svg)$/.test(relative)) continue;
  let text = readFileSync(join(root, relative), "utf8");
  if (relative === "app/screens/works/client.js") {
    const hits = text.match(/localhost/g) ?? [];
    if (hits.length !== 1 || !appKitHostGuard.test(text)) {
      fail(`${relative} must contain exactly one localhost, the app-kit host guard`);
    }
    text = text.replace(appKitHostGuard, "");
  }
  for (const pattern of forbiddenInBundle) {
    if (pattern.test(text)) fail(`${relative} contains forbidden ${pattern}`);
  }
}

// 7. Dev-only tools: still syntactically valid and not imported by the bundle.
const devTools = [
  "design/mockup/canvas.js",
  "src/content/fixtures.mjs",
  "src/content/reader.mjs",
  "src/contract/host.mjs",
  "src/host/server.mjs",
  "src/host/client.mjs",
  "scripts/works.mjs",
  "src/screens/works.mjs",
  "src/screens/works-write.mjs",
  "dev/dev.mjs",
  "dev/write.mjs",
];
for (const relative of devTools) {
  if (!existsSync(join(root, relative))) fail(`missing ${relative}`);
  const syntax = spawnSync(process.execPath, ["--check", join(root, relative)], {
    stdio: "inherit",
  });
  if (syntax.status !== 0) fail(`${relative} failed node --check`);
}

console.log("package ok");
