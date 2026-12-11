import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Several test files run the built CLI. Build once up front when dist is
// missing: test files run in parallel, so building from inside them races.
export default function setup() {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  if (existsSync(join(root, "dist/cli/index.js")) && existsSync(join(root, "dist/viewer/index.html"))) return;
  execFileSync("npm", ["run", "build"], { cwd: root, stdio: "ignore" });
}
