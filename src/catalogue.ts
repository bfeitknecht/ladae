// What the backend knows about a shop. `just publish` puts it on the site as
// catalogue.json, and the backend reads it there. So the image has no products.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { z } from "zod";
import type { Site } from "./site";
import { type Lang, languages } from "./strings";

const Named = z.object({ id: z.string(), name: z.string() });
const cents = z.int().nonnegative();
const Schema = z.object({
  version: z.string(),
  name: z.string(),
  email: z.email(),
  /** The first language is at the root of the site. */
  views: z
    .array(
      z.object({
        lang: z.enum(Object.keys(languages) as [Lang, ...Lang[]]),
        shipping: z.array(
          Named.extend({ cents, countries: z.array(z.string()) }),
        ),
        items: z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            variants: z.array(
              Named.extend({
                cents: cents.positive(),
                stock: cents.optional(),
              }),
            ),
          }),
        ),
      }),
    )
    .min(1),
});
export type Catalogue = z.infer<typeof Schema>;

export function catalogue({ config, views }: Site): Catalogue {
  const content = {
    name: config.name,
    email: config.email,
    views: views.map(({ lang, shipping, items }) => ({
      lang,
      shipping,
      items: items
        .filter((item) => item.variants.length)
        .map(({ id, title, variants }) => ({ id, title, variants })),
    })),
  };
  const version = Bun.hash(JSON.stringify(content)).toString(16);
  return Schema.parse({ version, ...content });
}

/** The catalogue of the published site. It keeps the last good copy. */
export class Published {
  private current?: Catalogue;
  private checked = 0;

  constructor(
    private site: string,
    private file: string,
  ) {
    if (existsSync(file))
      this.current = Schema.parse(JSON.parse(readFileSync(file, "utf8")));
  }

  /** `version` is the one that the buyer sees. */
  async get(version?: string): Promise<Catalogue> {
    const age = Date.now() - this.checked;
    const other = version !== undefined && version !== this.current?.version;
    // A wrong version from outside must not cause a request each time.
    if (!this.current || age > 5 * 60_000 || (other && age > 5_000)) {
      this.checked = Date.now();
      try {
        await this.load();
      } catch (error) {
        if (!this.current) throw error;
        console.warn(`Old catalogue in use: ${(error as Error).message}`);
      }
    }
    return this.current!;
  }

  private async load() {
    const response = await fetch(`${this.site}/catalogue.json`, {
      headers: { "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok)
      throw Error(`${this.site}/catalogue.json: ${response.status}`);
    const next = Schema.parse(await response.json());
    if (next.version === this.current?.version) return;
    this.current = next;
    writeFileSync(`${this.file}.new`, JSON.stringify(next));
    renameSync(`${this.file}.new`, this.file);
    console.log(`Catalogue ${next.version}`);
  }
}
