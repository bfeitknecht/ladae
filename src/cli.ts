import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { $ } from "bun";
import { build } from "./build";
import { preview } from "./preview";
import { inbox } from "./inbox";
import { publish } from "./publish";
import { loadSite, slug } from "./site";

const template = resolve(import.meta.dir, "../template");
const usage = `ladae <command> [site]

  new <site> [name]            make a site from the template
  inbox [site]                 list new photos, turn sorted folders into items
  serve [site] [--port 8080]   preview with drafts and test payments
  build [site]                 write the static site to <site>/public
  publish [site]               build and push to the pages branch

[site] is a folder. Without it, ladae uses the current folder.`;

async function create(dir: string, name: string) {
  slug(basename(dir));
  if (existsSync(dir)) throw Error(`${dir} exists`);
  // Bun.write makes new files: the ones in the Nix store are read-only.
  for (const file of new Bun.Glob("**/*").scanSync({
    cwd: template,
    dot: true,
  }))
    if (!/^(items|inbox|public|\.cache)\//.test(file))
      await Bun.write(`${dir}/${file}`, Bun.file(`${template}/${file}`));
  const config = `${dir}/site.toml`;
  writeFileSync(
    config,
    readFileSync(config, "utf8").replace(
      /^name = .*$/m,
      () => `name = ${JSON.stringify(name)}`,
    ),
  );
  for (const folder of ["items", "inbox"]) mkdirSync(`${dir}/${folder}`);
  await $`git init -q -b main ${dir}`;
  console.log(`Made ${dir}\nEdit site.toml and pages/. Put photos in inbox/.`);
}

async function main(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { port: { type: "string", default: "8080" } },
  });
  const [command, path, name] = positionals;
  const dir = resolve(path ?? ".");
  switch (command) {
    case "new":
      if (!path) throw Error(usage);
      return create(dir, name || basename(dir));
    case "inbox":
      return inbox(dir);
    case "serve":
      return preview(dir, Number(values.port));
    case "build":
    case "publish": {
      const site = loadSite(dir);
      const out = `${dir}/public`;
      await build(site, out);
      console.log(
        `Built ${site.views[0]!.items.length} items in ${relative(process.cwd(), out)}`,
      );
      if (command !== "publish") return;
      for (const { lang, pages } of site.views)
        for (const { id, html } of pages)
          if (/\[[^\]]+\]/.test(html))
            console.warn(
              `Warning: pages/${id}.${lang}.md still has [brackets]`,
            );
      return publish(dir, out);
    }
    default:
      throw Error(usage);
  }
}

try {
  await main(Bun.argv.slice(2));
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
