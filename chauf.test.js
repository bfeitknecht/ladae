import { expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { $ } from "bun";

test("import keeps originals private and preserves local edits", async () => {
  const site = mkdtempSync(`${tmpdir()}/chauf-`);
  const source = `${site}/inbox/print`;
  const target = `${site}/items/print`;
  const manifest = 'title = "Proof"\ncategory = "Prints"\n';
  try {
    mkdirSync(source, { recursive: true });
    writeFileSync(`${site}/site.toml`, readFileSync("template/site.toml"));
    writeFileSync(`${source}/manifest.toml`, manifest);
    await $`magick -size 30x20 xc:red ${source}/b.png`;
    await $`magick -size 20x30 xc:blue ${source}/a.png`;
    await $`bun chauf.js import ${site}`.quiet();
    expect(await $`magick identify -format %w ${target}/001.webp`.text()).toBe(
      "20",
    );
    writeFileSync(
      `${target}/manifest.toml`,
      manifest + 'description = "</script>edited"\n',
    );
    await $`bun chauf.js import ${site}`.quiet();
    await $`bun chauf.js build ${site}`.quiet();
    const html = readFileSync(`${site}/public/index.html`, "utf8");
    expect(html).toContain("002.webp");
    expect(html).toContain("\\u003c/script>edited");
    expect(
      Array.from(new Bun.Glob("**/*").scanSync(`${site}/public`)).sort(),
    ).toEqual(["index.html", "items/print/001.webp", "items/print/002.webp"]);
    writeFileSync(`${target}/manifest.toml`, manifest + "cents = -1");
    expect(
      (await $`bun chauf.js build ${site}`.quiet().nothrow()).exitCode,
    ).not.toBe(0);
  } finally {
    rmSync(site, { recursive: true });
  }
});
