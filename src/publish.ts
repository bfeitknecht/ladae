// Pushes the static build to the `pages` branch of the site's own repository.
// GitHub Pages and Tangled Sites both serve that branch.
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { $ } from "bun";

export async function publish(dir: string, out: string) {
  const top = await $`git rev-parse --show-toplevel`.cwd(dir).quiet().nothrow();
  if (top.exitCode || top.text().trim() !== realpathSync(dir))
    throw Error(`${dir} is not a git repository of its own. Run: git init`);
  const git = (
    await $`git rev-parse --absolute-git-dir`.cwd(dir).text()
  ).trim();

  const remote = await $`git ls-remote --exit-code origin refs/heads/pages`
    .cwd(dir)
    .quiet()
    .nothrow();
  // Exit code 2: the remote answers, but has no such branch yet.
  if (remote.exitCode && remote.exitCode !== 2)
    throw Error(`Cannot read origin of ${dir}:\n${remote.stderr}`);
  const parent = remote.text().split("\t")[0]!.trim();
  if (parent) await $`git fetch -q origin refs/heads/pages`.cwd(dir);

  const temp = mkdtempSync(`${tmpdir()}/ladae-`);
  try {
    const env = {
      ...process.env,
      GIT_INDEX_FILE: `${temp}/index`,
      GIT_DIR: git,
      GIT_WORK_TREE: out,
    };
    await $`git add -A -f .`.cwd(out).env(env);
    const tree = (await $`git write-tree`.env(env).text()).trim();
    if (
      parent &&
      (await $`git rev-parse ${parent + "^{tree}"}`.env(env).text()).trim() ===
        tree
    )
      return console.log("The published site is up to date.");
    const parents = parent ? ["-p", parent] : [];
    const commit = (
      await $`git commit-tree ${tree} ${parents} -m ${"Publish the site"}`
        .env(env)
        .text()
    ).trim();
    await $`git push -q origin ${commit}:refs/heads/pages`.cwd(dir);
    console.log(`Pushed ${commit.slice(0, 7)} to the pages branch.`);
  } finally {
    rmSync(temp, { recursive: true });
  }
}
