import { afterEach, beforeEach, expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createEditor } from "../src/edit";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(`${tmpdir()}/ladae-`);
  cpSync(`${import.meta.dir}/../template`, dir, { recursive: true });
});
afterEach(() => rmSync(dir, { recursive: true }));

async function save(form: Record<string, string>, from = "same-origin") {
  const response = await createEditor(dir).request("/", {
    method: "POST",
    headers: { "Sec-Fetch-Site": from },
    body: new URLSearchParams(form),
  });
  return decodeURIComponent(response.headers.get("location") ?? "");
}

test("saves a text in all languages, or not at all", async () => {
  const home = `${dir}/pages/home.de.md`;
  expect(await save({ id: "home", de: "Hallo", en: "" })).toContain(
    "Not saved",
  );
  expect(existsSync(home)).toBe(false);
  expect(await save({ id: "home", de: "Hallo", en: "Hello" })).toContain(
    "Saved",
  );
  expect(readFileSync(home, "utf8")).toBe("Hallo\n");
  await save({ id: "home", de: "", en: "" });
  expect(existsSync(home)).toBe(false);
});

test("keeps other pages and files safe", async () => {
  const about = readFileSync(`${dir}/pages/about.de.md`, "utf8");
  expect(await save({ id: "about", de: "", en: "" })).toContain("Not saved");
  expect(await save({ id: "about", de: "Ohne Titel", en: "x" })).toContain(
    "Not saved",
  );
  expect(await save({ id: "../site", de: "# x", en: "# x" })).toContain(
    "No such page",
  );
  await save({ id: "about", de: "# Neu", en: "# New" }, "cross-site");
  expect(readFileSync(`${dir}/pages/about.de.md`, "utf8")).toBe(about);
});
