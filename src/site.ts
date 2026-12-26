// Reads one site folder: site.toml, pages/*.md and items/*/manifest.toml.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { z } from "zod";

const text = z.string().trim().min(1);
const cents = z.int().positive();
const stock = z.int().nonnegative().optional();
const unique = (names: string[]) => new Set(names).size === names.length;

const Config = z
  .strictObject({
    name: text,
    description: text,
    email: z.email(),
    lang: z.enum(["de", "en"]).default("de"),
    categories: z.array(text).refine(unique, "Duplicate category").default([]),
    orders: z.enum(["email", "shop"]).default("email"),
    url: z.url({ protocol: /^https?$/ }).optional(),
    shipping: z
      .array(
        z
          .strictObject({
            name: text,
            cents: z.int().nonnegative(),
            countries: z.array(z.string().regex(/^[A-Z]{2}$/)),
          })
          .refine((s) => s.countries.length || !s.cents, {
            error: "Pickup (no countries) must cost 0 cents",
          }),
      )
      .refine((all) => unique(all.map((s) => s.name)), "Duplicate name")
      .default([]),
  })
  .refine((c) => c.orders === "email" || c.shipping.length, {
    error: 'orders = "shop" needs at least one [[shipping]]',
  });

const Manifest = z
  .strictObject({
    title: text,
    description: z.string().default(""),
    category: text.optional(),
    cents: cents.optional(),
    stock,
    variants: z
      .array(z.strictObject({ name: text, cents: cents.optional(), stock }))
      .min(1)
      .refine((all) => unique(all.map((v) => v.name)), "Duplicate name")
      .optional(),
    enquiry: z.boolean().default(false),
    draft: z.boolean().default(false),
    /** true: the model that works for most photos. */
    cutout: z
      .union([
        z.boolean(),
        z.enum(["u2net", "isnet-general-use", "birefnet-general-lite"]),
      ])
      .default(true),
  })
  .superRefine((m, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    const priced = m.cents !== undefined || m.variants !== undefined;
    if (m.enquiry && priced) issue("Use enquiry or a price, not both");
    if (m.stock !== undefined && m.variants) issue("Set stock on each variant");
    if (m.stock !== undefined && !priced) issue("stock needs a price");
    if (m.variants?.some((v) => (v.cents ?? m.cents) === undefined))
      issue("Set cents on the item or on each variant");
  });

export type Config = z.infer<typeof Config>;
export type Shipping = Config["shipping"][number];
export type Variant = { name: string; cents: number; stock?: number };
export type Item = {
  id: string;
  title: string;
  description: string;
  category?: string;
  enquiry: boolean;
  /** Empty: the item is not for sale. One unnamed variant: one price. */
  variants: Variant[];
  images: string[];
};
export type Page = { id: string; title: string; html: string };
export type Site = {
  dir: string;
  config: Config;
  items: Item[];
  pages: Page[];
};

function parse<T extends z.ZodType>(schema: T, path: string): z.output<T> {
  if (!existsSync(path)) throw Error(`Missing ${path}`);
  let data: unknown;
  try {
    data = Bun.TOML.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw Error(`${path}: ${(error as Error).message}`);
  }
  const result = schema.safeParse(data);
  if (!result.success) throw Error(`${path}\n${z.prettifyError(result.error)}`);
  return result.data;
}

/** The slug folders in `path`, sorted. */
export function folders(path: string): string[] {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => slug(d.name))
    .sort();
}

export function slug(name: string): string {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name))
    throw Error(
      `Invalid folder name "${name}". Use a-z, 0-9 and single hyphens.`,
    );
  return name;
}

export const loadConfig = (dir: string) => parse(Config, `${dir}/site.toml`);

export function loadManifest(folder: string, { categories }: Config) {
  const path = `${folder}/manifest.toml`;
  const manifest = parse(Manifest, path);
  if (manifest.category && !categories.includes(manifest.category))
    throw Error(`${path}: category "${manifest.category}" is not in site.toml`);
  return manifest;
}

function loadPages(dir: string): Page[] {
  if (!existsSync(`${dir}/pages`)) return [];
  return readdirSync(`${dir}/pages`)
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map((file) => {
      const source = readFileSync(`${dir}/pages/${file}`, "utf8");
      const title = /^# (.+)\n/.exec(source);
      if (!title) throw Error(`pages/${file} must start with "# Title"`);
      return {
        id: slug(file.slice(0, -3)),
        title: title[1]!.trim(),
        html: Bun.markdown.html(source.slice(title[0].length)),
      };
    });
}

/** Drafts are left out unless `drafts` is set (local preview). */
export function loadSite(dir: string, { drafts = false } = {}): Site {
  const config = loadConfig(dir);
  const items = folders(`${dir}/items`).flatMap((id): Item[] => {
    const folder = `${dir}/items/${id}`;
    const m = loadManifest(folder, config);
    if (m.draft && !drafts) return [];
    const images = readdirSync(folder)
      .filter((file) => /^[\w-]+\.(webp|png|jpg|svg)$/.test(file))
      .sort();
    if (!images.length) throw Error(`No images in ${folder}`);
    const variants = m.variants
      ? m.variants.map((v) => ({ ...v, cents: (v.cents ?? m.cents)! }))
      : m.cents === undefined
        ? []
        : [{ name: "", cents: m.cents, stock: m.stock }];
    const { title, description, category, enquiry } = m;
    return [{ id, title, description, category, enquiry, variants, images }];
  });
  return { dir, config, items, pages: loadPages(dir) };
}
