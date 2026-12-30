// Checks every page of a site in Chromium: WCAG 2.2 A and AA with axe, light
// and dark, no sideways scroll at 320 px. Then the bag of the demo with the
// keyboard only. Run: just test --a11y [site]
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { serveStatic } from "@hono/bun";
import { Hono } from "hono";
import puppeteer from "puppeteer-core";
import { build } from "../src/build";
import { loadSite } from "../src/site";

const demo = resolve(import.meta.dir, "../template");
const site = process.argv[2] ? resolve(process.argv[2]) : demo;
const out = mkdtempSync(`${tmpdir()}/ladae-`);
const app = new Hono().get("*", serveStatic({ root: out }));
const server = Bun.serve({ port: 0, fetch: app.fetch });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROMIUM!,
  args: ["--no-sandbox"],
});
const problems: string[] = [];
const check = (ok: boolean, text: string) => ok || problems.push(text);

try {
  await build(loadSite(site), out);
  const paths = Array.from(new Bun.Glob("**/index.html").scanSync(out))
    .map((file) => file.replace(/index\.html$/, ""))
    .sort();
  const page = await browser.newPage();
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("requestfailed", (request) =>
    problems.push(`Failed: ${request.url()}`),
  );
  page.on("response", (r) => check(r.ok(), `${r.status()}: ${r.url()}`));
  const go = (path: string) =>
    page.goto(new URL(path, server.url).href, { waitUntil: "networkidle0" });
  const axe = resolve(import.meta.dir, "../node_modules/axe-core/axe.min.js");

  async function audit(name: string) {
    await page.addScriptTag({ path: axe });
    const found = await page.evaluate(async () => {
      const { axe } = globalThis as unknown as {
        axe: {
          run(options: object): Promise<{
            violations: {
              id: string;
              help: string;
              nodes: { html: string }[];
            }[];
          }>;
        };
      };
      const tags = [
        "wcag2a",
        "wcag2aa",
        "wcag21a",
        "wcag21aa",
        "wcag22aa",
        "best-practice",
      ];
      const { violations } = await axe.run({ runOnly: tags });
      // WCAG 1.4.3 exempts a brand name from the contrast rule. Nothing else.
      for (const v of violations)
        if (v.id === "color-contrast")
          v.nodes = v.nodes.filter((n) => !n.html.startsWith('<a id="brand"'));
      return violations
        .filter((v) => v.nodes.length)
        .map(
          (v) =>
            `${v.id}: ${v.help}\n    ${v.nodes.map((n) => n.html).join("\n    ")}`,
        );
    });
    problems.push(...found.map((text) => `${name} ${text}`));
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    check(wide <= 0, `${name} scrolls sideways by ${wide}px`);
  }

  for (const [width, scheme] of [
    [1280, "light"],
    [320, "dark"],
  ] as const) {
    await page.emulateMediaFeatures([
      { name: "prefers-color-scheme", value: scheme },
    ]);
    await page.setViewport({ width, height: 800 });
    for (const path of paths) {
      await go(path);
      await audit(`/${path} (${width}px)`);
    }
  }

  if (site === demo) {
    // Keyboard only: buy a shirt, add one more, remove it.
    const focus = () =>
      page.evaluate(
        () =>
          document.activeElement?.getAttribute("aria-label") ??
          document.activeElement?.textContent?.trim() ??
          "",
      );
    async function tabTo(text: string) {
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press("Tab");
        if ((await focus()).startsWith(text)) return;
      }
      throw Error(`Tab does not reach "${text}"`);
    }
    const status = () =>
      page.$eval("#status", (node) => node.textContent ?? "");
    await go("en/items/03-bloom/");
    await page.keyboard.press("Tab");
    check(
      (await focus()) === "Skip to content",
      "The first Tab must reach the skip link",
    );
    await tabTo("Add to bag");
    await page.keyboard.press("Enter");
    check(
      (await focus()) === "Bag",
      "The small bag must open with the focus on its title",
    );
    await audit("/en/items/03-bloom/ with the small bag");
    await tabTo("Checkout");
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      page.keyboard.press("Enter"),
    ]);
    await audit("/en/bag/ with a piece");
    await tabTo("One more");
    await page.keyboard.press("Enter");
    check(
      (await focus()).startsWith("One more"),
      "The focus must stay on the button",
    );
    check(
      (await status()).includes("Bloom tee, S: 2"),
      `Wrong status: ${await status()}`,
    );
    await tabTo("Quantity");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("3");
    check(
      (await focus()).startsWith("Quantity"),
      "The focus must stay in the number",
    );
    await page.keyboard.press("Enter");
    check(
      (await status()).includes("Bloom tee, S: 3"),
      `Wrong status: ${await status()}`,
    );
    await tabTo("Remove");
    await page.keyboard.press("Enter");
    check(
      (await focus()) === "Bag",
      "After the last piece the focus goes to the title",
    );
  }
  console.log(`Checked ${paths.length} pages.`);
} finally {
  await browser.close();
  await server.stop(true);
  rmSync(out, { recursive: true });
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
