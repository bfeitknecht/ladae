// The photo pipeline. Loose photos get previews for sorting (by you or an
// agent). Folders with a manifest become items. Originals never change.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { homedir } from "node:os";
import { extname } from "node:path";
import { $ } from "bun";
import { folders, loadConfig, loadManifest } from "./site";

// The cutout models: 200 MB, shared by all sites.
const models = `${process.env.XDG_CACHE_HOME || `${homedir()}/.cache`}/ladae/models`;
// Drop EXIF, XMP and GPS. Keep the colour profile: phones save Display P3.
const clean = ["+profile", "!icc,*", "+set", "comment"];

const photos = (folder: string) =>
  readdirSync(folder)
    .filter((file) => /\.(jpe?g|png|webp|heic|heif|avif|tiff?)$/i.test(file))
    .sort();

/** Converts the photos of one inbox folder into items/<id>. */
async function convert(dir: string, id: string) {
  const source = `${dir}/inbox/${id}`;
  const { cutout } = loadManifest(source, loadConfig(dir));
  const files = photos(source);
  if (!files.length) throw Error(`No photos in ${source}`);
  const stage = `${dir}/.cache/stage/${id}`;
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(`${stage}/item`, { recursive: true });
  for (const [i, file] of files.entries()) {
    // A fixed name: ImageMagick gives a meaning to some characters.
    const original = `${stage}/original${extname(file).toLowerCase()}`;
    const input = `${stage}/input.png`;
    const image = `${stage}/item/${String(i + 1).padStart(3, "0")}.webp`;
    copyFileSync(`${source}/${file}`, original);
    await $`magick ${original + "[0]"} -auto-orient -resize ${"2000x2000>"} ${clean} ${input}`.quiet();
    const opaque = (
      await $`magick identify -format ${"%[opaque]"} ${input}`.text()
    ).trim();
    if (cutout && i === 0 && opaque.toLowerCase() === "true") {
      console.log(`Cut out ${id}/${file}`);
      await $`U2NET_HOME=${models} uv run --quiet --locked --script ${import.meta.dir}/cutout.py ${cutout === true ? "u2net" : cutout} ${input} ${input}`;
    }
    await $`magick ${input} -quality 88 ${image}`.quiet();
  }
  copyFileSync(`${source}/manifest.toml`, `${stage}/item/manifest.toml`);
  mkdirSync(`${dir}/items`, { recursive: true });
  renameSync(`${stage}/item`, `${dir}/items/${id}`);
  rmSync(stage, { recursive: true });
  console.log(`Added items/${id}`);
}

/** Writes a small JPEG that people and agents can open, also for HEIC. */
async function preview(dir: string, file: string) {
  const target = `${dir}/.cache/inbox/${file.replaceAll("/", "--")}.jpg`;
  const copy = `${dir}/.cache/inbox/original${extname(file).toLowerCase()}`;
  copyFileSync(`${dir}/inbox/${file}`, copy);
  const taken = (
    await $`magick identify -format ${"%[EXIF:DateTimeOriginal]"} ${copy + "[0]"}`
      .quiet()
      .text()
  ).trim();
  await $`magick ${copy + "[0]"} -auto-orient -resize ${"1024x1024>"} -background white -flatten ${clean} -quality 80 ${target}`.quiet();
  rmSync(copy);
  console.log(`  inbox/${file}  ${taken || "no date"}  ${target}`);
}

function reason(error: unknown): string {
  if (!(error instanceof $.ShellError)) return (error as Error).message;
  if (error.exitCode === 137) return "out of memory (use another cutout model)";
  // Progress bars fill stderr. The last line has the error.
  return error.stderr
    .toString()
    .trim()
    .split(/[\r\n]/)
    .at(-1)!;
}

export async function inbox(dir: string) {
  loadConfig(dir);
  mkdirSync(`${dir}/inbox`, { recursive: true });
  rmSync(`${dir}/.cache/inbox`, { recursive: true, force: true });
  mkdirSync(`${dir}/.cache/inbox`, { recursive: true });
  const loose = photos(`${dir}/inbox`);
  const failed: string[] = [];
  for (const id of folders(`${dir}/inbox`)) {
    if (existsSync(`${dir}/items/${id}`)) continue;
    if (!existsSync(`${dir}/inbox/${id}/manifest.toml`)) {
      loose.push(
        ...photos(`${dir}/inbox/${id}`).map((file) => `${id}/${file}`),
      );
      continue;
    }
    // One bad folder must not stop the others.
    try {
      await convert(dir, id);
    } catch (error) {
      failed.push(`${id}: ${reason(error)}`);
    }
  }
  if (loose.length) {
    console.log(
      "These photos need a folder and a manifest.toml (see AGENTS.md):",
    );
    for (const file of loose) await preview(dir, file);
  }
  if (failed.length) throw Error(`Not added:\n${failed.join("\n")}`);
}
