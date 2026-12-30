import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { $ } from "bun";

let temp: string;
let site: string;
const ladae = (...args: string[]) =>
  $`bun ${import.meta.dir}/../src/cli.ts ${args}`.cwd(temp).quiet().nothrow();
const files = (path: string) =>
  Array.from(new Bun.Glob("**/*").scanSync({ cwd: path, dot: true })).sort();

beforeEach(async () => {
  temp = mkdtempSync(`${tmpdir()}/ladae-`);
  site = `${temp}/my-shop`;
  const made = await ladae("new", "./my-shop", 'Zoë "Z" $& Co');
  expect(made.stderr.toString()).toBe("");
});
afterEach(() => rmSync(temp, { recursive: true }));

function add(folder: string, manifest: string) {
  mkdirSync(`${site}/${folder}`, { recursive: true });
  writeFileSync(`${site}/${folder}/manifest.toml`, manifest);
}

test("new makes an empty site that builds", async () => {
  expect(existsSync(`${site}/.git`)).toBe(true);
  expect(files(`${site}/items`)).toEqual([]);
  // Without a path, a command uses the current folder.
  const cli = `${import.meta.dir}/../src/cli.ts`;
  expect((await $`bun ${cli} build`.cwd(site).quiet()).exitCode).toBe(0);
  expect(readFileSync(`${site}/public/index.html`, "utf8")).toContain(
    "<title>Zoë &quot;Z&quot; $&amp; Co</title>",
  );
  expect((await ladae("new", "./my-shop")).exitCode).toBe(1);
  expect((await ladae("new", "./My Shop")).exitCode).toBe(1);
});

test("inbox previews loose photos and imports sorted folders", async () => {
  add("inbox/print", 'title = "Proof"\ncutout = false\n');
  add("inbox/broken", 'titel = "Typo"\n');
  await $`magick -size 30x20 xc:red ${site}/inbox/print/b.png`;
  // A location in the photo must not reach the site.
  await $`magick -size 20x30 xc:blue -set comment SECRET ${site}/inbox/print/a.jpg`;
  await $`magick -size 20x30 xc:blue ${site}/inbox/IMG_1.jpg`;
  const run = await ladae("inbox", "./my-shop");
  expect(run.exitCode).toBe(1);
  expect(run.stderr.toString()).toContain("broken");
  expect(run.stdout.toString()).toContain("inbox/IMG_1.jpg");
  expect(files(`${site}/.cache/inbox`)).toEqual(["IMG_1.jpg.jpg"]);
  expect(files(`${site}/items`)).toEqual([
    "print/001.webp",
    "print/002.webp",
    "print/manifest.toml",
  ]);
  const first = `${site}/items/print/001.webp`;
  expect(await $`magick identify -format %w ${first}`.text()).toBe("20");
  expect(readFileSync(first).includes("SECRET")).toBe(false);

  // A second run keeps manual edits.
  writeFileSync(
    `${site}/items/print/manifest.toml`,
    'title = "</script>Edited"\n',
  );
  rmSync(`${site}/inbox/broken`, { recursive: true });
  expect((await ladae("inbox", "./my-shop")).exitCode).toBe(0);
  expect((await ladae("build", "./my-shop")).exitCode).toBe(0);
  const html = readFileSync(`${site}/public/index.html`, "utf8");
  expect(html).toContain("\\u003c/script>Edited");
  expect(html).toContain("&lt;/script&gt;Edited");
  expect(files(`${site}/public/items`)).toEqual([
    "print/001.webp",
    "print/002.webp",
    "print/index.html",
    "print/small/001.webp",
  ]);
});

test("build leaves drafts out and names a manifest error", async () => {
  add("items/idea", 'title = "Idea"\ndraft = true\n');
  await $`magick -size 20x20 xc:red ${site}/items/idea/001.png`;
  expect((await ladae("build", "./my-shop")).stdout.toString()).toContain(
    "Built 0 items",
  );
  for (const wrong of [
    "cents = -1",
    "cents = 1.5",
    'description = { de = "Nur Deutsch" }',
    'alt = ["One", "Two"]',
    "stock = 1",
    'category = "None"',
    "cents = 100\nenquiry = true",
    'variants = [{ name = "S" }]',
    'cents = 1\nvariants = [{ name = "S" }, { name = "S" }]',
  ]) {
    add("items/idea", `title = "Idea"\n${wrong}\n`);
    const run = await ladae("build", "./my-shop");
    expect(run.exitCode).toBe(1);
    expect(run.stderr.toString()).toContain("idea/manifest.toml");
  }
});

test("publish adds commits to the pages branch only", async () => {
  await $`git init -q --bare ${temp}/remote.git`;
  await $`git remote add origin ${temp}/remote.git`.cwd(site);
  await $`git config user.name Test && git config user.email test@example.com`.cwd(
    site,
  );
  const count = async () =>
    Number(await $`git -C ${temp}/remote.git rev-list --count pages`.text());

  const first = await ladae("publish", "./my-shop");
  expect(first.stderr.toString()).toContain("legal.de.md still has");
  expect(await count()).toBe(1);
  const published =
    await $`git -C ${temp}/remote.git ls-tree -r --name-only pages`.text();
  expect(published).toContain("en/about/index.html");
  expect(published).not.toContain("site.toml");
  expect((await ladae("publish", "./my-shop")).stdout.toString()).toContain(
    "up to date",
  );
  const config = `${site}/site.toml`;
  writeFileSync(config, readFileSync(config, "utf8").replace("Small", "Tiny"));
  await ladae("publish", "./my-shop");
  expect(await count()).toBe(2);
  // The index and the branch of the site stay as they were.
  expect(await $`git diff --cached --name-only`.cwd(site).text()).toBe("");

  rmSync(`${site}/.git`, { recursive: true });
  expect((await ladae("publish", "./my-shop")).exitCode).toBe(1);
});

test("every language gets its own pages", async () => {
  add(
    "items/cup",
    'title = { de = "Tasse", en = "Cup" }\nalt = [{ de = "Rot", en = "Red" }]\ncents = 4000\n',
  );
  await $`magick -size 20x20 xc:red ${site}/items/cup/001.png`;
  for (const lang of ["de", "en"])
    writeFileSync(`${site}/pages/home.${lang}.md`, "# Hallo Welt\n\nText\n");
  mkdirSync(`${site}/static`);
  writeFileSync(`${site}/static/a.txt`, "a");
  writeFileSync(`${site}/static/favicon.svg`, "<svg/>");
  const config = `${site}/site.toml`;
  writeFileSync(
    config,
    readFileSync(config, "utf8").replace(
      /^# url = .*$/m,
      'url = "https://example.com"',
    ),
  );
  expect((await ladae("build", "./my-shop")).stderr.toString()).toBe("");
  const read = (path: string) =>
    readFileSync(`${site}/public/${path}index.html`, "utf8");
  expect(read("items/cup/")).toContain('<html lang="de">');
  expect(read("items/cup/")).toContain('alt="Rot"');
  expect(read("en/items/cup/")).toContain('<html lang="en">');
  expect(read("en/items/cup/")).toContain('alt="Red"');
  expect(read("en/items/cup/")).toContain('src="../../../items/cup/001.png"');

  expect(readFileSync(`${site}/public/sitemap.xml`, "utf8")).toContain(
    "<loc>https://example.com/en/items/cup/</loc>",
  );
  expect(read("")).toContain("Hallo Welt");
  expect(existsSync(`${site}/public/home`)).toBe(false);
  expect(existsSync(`${site}/public/static/a.txt`)).toBe(true);
  expect(readFileSync(`${site}/public/index.html`, "utf8")).toContain(
    'href="./static/favicon.svg"',
  );

  // One language less: the pages go, nothing else has to change.
  writeFileSync(
    config,
    readFileSync(config, "utf8").replace('["de", "en"]', '["de"]'),
  );
  expect((await ladae("build", "./my-shop")).exitCode).toBe(0);
  expect(existsSync(`${site}/public/en`)).toBe(false);
  expect(read("")).not.toContain("English");
});
