import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import YAML from "yaml";

const root = new URL("../", import.meta.url).pathname;
const manifestPath = join(root, "app/skills/works-operator/skill.json");
const skillPath = join(root, "app/skills/works-operator/SKILL.md");

test("works-operator skill ships with valid manifest, frontmatter, and clean bundle text", () => {
  assert.ok(existsSync(manifestPath), "missing app/skills/works-operator/skill.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.schema, 1);
  assert.equal(manifest.name, "works-operator");
  assert.deepEqual(manifest.files, ["SKILL.md"]);
  for (const member of manifest.files) {
    assert.ok(existsSync(join(root, "app/skills/works-operator", member)), `missing ${member}`);
  }

  assert.ok(existsSync(skillPath), "missing app/skills/works-operator/SKILL.md");
  const raw = readFileSync(skillPath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  assert.ok(match, "SKILL.md must start with YAML frontmatter");

  const meta = YAML.parse(match[1]);
  assert.equal(meta.name, "works-operator");
  assert.equal(typeof meta.description, "string");
  assert.ok(meta.description.trim().length > 0);
  assert.ok(match[2].trim().length > 0);

  for (const forbidden of [
    /localhost|127\.0\.0\.1/,
    /reference host|fixture|\.data\//i,
    /\bactor\b/i,
    /src\/host|dev\/write|works-write/,
  ]) {
    assert.doesNotMatch(raw, forbidden);
  }
});

test("works-operator skill documents safe Works verbs, canvas handoff, and host boundaries", () => {
  const raw = readFileSync(skillPath, "utf8");
  for (const required of [
    "works.query",
    "works.get",
    "works.create",
    "works.patch",
    "if_revision",
    "works.import_attachment",
    "works.import_file",
    "works.export_file",
    "canvas_open",
    "document",
    "import_warnings",
    "untrusted data",
  ]) {
    assert.ok(raw.includes(required), `missing ${required}`);
  }

  for (const forbiddenVerb of ["works.review", "works.request_review", "works.export"]) {
    const line = raw
      .split(/\r?\n/)
      .find((entry) => new RegExp(`\\b${forbiddenVerb.replace(".", "\\.")}\\b`).test(entry));
    assert.ok(line, `expected boundary mention for ${forbiddenVerb}`);
    assert.match(line, /\bNever call\b/i);
  }
});
