// The published site, fetched with git from its `pages` branch. The container
// serves these files and takes the prices from them, so both always match.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { $ } from "bun";
import { type Catalogue, parseCatalogue } from "./catalogue";

export class Checkout {
  /** The folder with the pages. */
  root = "";
  private current?: Catalogue;
  private checked = 0;
  private running?: Promise<void>;
  private git: string;
  private www: string;

  constructor(
    private repo: string,
    data: string,
  ) {
    this.git = `${data}/site.git`;
    this.www = `${data}/www`;
    mkdirSync(this.www, { recursive: true });
  }

  /** Gets the site, or the last good copy when the git server is away. */
  async start() {
    if (!existsSync(this.git)) await $`git init -q --bare ${this.git}`;
    try {
      await this.pull();
    } catch (error) {
      const last =
        await $`git --git-dir=${this.git} rev-parse -q --verify refs/live`
          .quiet()
          .nothrow();
      if (last.exitCode) throw error;
      console.warn(`Old site in use. ${reason(error)}`);
      await this.use(last.text().trim());
    }
  }

  /** `version` is the catalogue that the buyer sees. */
  async catalogue(version?: string): Promise<Catalogue> {
    const other = version !== undefined && version !== this.current!.version;
    // A wrong version from outside must not cause a request each time.
    if (other && Date.now() - this.checked > 5_000) await this.update();
    return this.current!;
  }

  /** Looks for a new version. A failure keeps the old one. */
  async update() {
    await this.pull().catch((error) =>
      console.warn(`Old site in use. ${reason(error)}`),
    );
  }

  private pull(): Promise<void> {
    this.checked = Date.now();
    this.running ??= this.fetch().finally(() => (this.running = undefined));
    return this.running;
  }

  private async fetch() {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
    await $`timeout 60 git --git-dir=${this.git} fetch -q --depth 1 --no-tags ${this.repo} +refs/heads/pages:refs/next`
      .env(env)
      .quiet();
    const next = await $`git --git-dir=${this.git} rev-parse refs/next`.text();
    await this.use(next.trim());
  }

  private async use(commit: string) {
    const root = `${this.www}/${commit}`;
    if (root === this.root) return;
    if (!existsSync(root)) {
      const stage = `${root}.new`;
      rmSync(stage, { recursive: true, force: true });
      mkdirSync(stage);
      await $`git --git-dir=${this.git} --work-tree=${stage} checkout -f ${commit} -- .`.quiet();
      renameSync(stage, root);
    }
    // A broken catalogue stops here, and the old site stays.
    this.current = parseCatalogue(
      readFileSync(`${root}/catalogue.json`, "utf8"),
    );
    this.root = root;
    await $`git --git-dir=${this.git} update-ref refs/live ${commit}`;
    for (const old of readdirSync(this.www))
      if (old !== commit) rmSync(`${this.www}/${old}`, { recursive: true });
    console.log(`Site ${commit.slice(0, 7)}`);
  }
}

const reason = (error: unknown) =>
  error instanceof $.ShellError
    ? error.stderr.toString().trim()
    : (error as Error).message;
