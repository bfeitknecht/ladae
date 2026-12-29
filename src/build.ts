// Writes static pages and images. The result works on any static host.
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { $ } from "bun";
import { catalogue } from "./catalogue";
import { render } from "./page";
import type { Site } from "./site";

const web = `${import.meta.dir}/../web`;

async function script(): Promise<string> {
  const result = await Bun.build({
    entrypoints: [`${web}/shop.ts`],
    minify: true,
  });
  return result.outputs[0]!.text();
}

/** A copy for the grid, at most 800 px. The cache key is the content. */
async function small(site: Site, source: string, target: string) {
  if (source.endsWith(".svg")) return copyFileSync(source, target);
  const hash = Bun.hash(await Bun.file(source).bytes()).toString(16);
  const cached = `${site.dir}/.cache/small/${hash}.webp`;
  if (!existsSync(cached)) {
    mkdirSync(`${site.dir}/.cache/small`, { recursive: true });
    await $`magick ${source} -resize ${"800x800>"} -quality 82 ${cached}`.quiet();
  }
  copyFileSync(cached, target);
}

export async function build(site: Site, out: string) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const { id, images } of site.views[0]!.items) {
    const from = `${site.dir}/items/${id}`;
    const to = `${out}/items/${id}`;
    mkdirSync(`${to}/small`, { recursive: true });
    for (const { file } of images)
      copyFileSync(`${from}/${file}`, `${to}/${file}`);
    const { file } = images[0]!;
    await small(site, `${from}/${file}`, `${to}/small/${file}`);
  }

  // Fonts and other files that style.css or a page uses.
  if (existsSync(`${site.dir}/static`))
    cpSync(`${site.dir}/static`, `${out}/static`, { recursive: true });

  const own = Bun.file(`${site.dir}/style.css`);
  const style =
    (await Bun.file(`${web}/style.css`).text()) +
    ((await own.exists()) ? await own.text() : "");
  const code = await script();
  const file = Bun.file(`${site.dir}/script.js`);
  const extra = (await file.exists()) ? await file.text() : "";
  if (extra) await Bun.write(`${out}/script.js`, extra);
  await Bun.write(`${out}/style.css`, style);
  await Bun.write(`${out}/shop.js`, code);
  // A new version gets a new address, so no browser keeps the old file.
  const version = Bun.hash(style + code + extra).toString(16);
  const paths: string[] = [];
  for (const view of site.views)
    for (const [path, page] of await render(site, view, version, !!extra)) {
      await Bun.write(`${out}/${path}index.html`, page);
      if (!path.endsWith("bag/")) paths.push(path);
    }
  if (site.config.url)
    await Bun.write(
      `${out}/sitemap.xml`,
      `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((path) => `  <url><loc>${site.config.url}/${path}</loc></url>`).join("\n")}
</urlset>
`,
    );

  if (site.config.api)
    await Bun.write(`${out}/catalogue.json`, JSON.stringify(catalogue(site)));
  // GitHub Pages: no Jekyll, and the custom domain.
  await Bun.write(`${out}/.nojekyll`, "");
  const host = site.config.url && new URL(site.config.url).hostname;
  if (host && !host.endsWith(".github.io"))
    await Bun.write(`${out}/CNAME`, `${host}\n`);
}
