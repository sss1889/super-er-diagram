// End-to-end smoke test: generate the fictional example site with the real
// CLI, serve it over plain HTTP, and make sure the viewer actually renders.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const root = fileURLToPath(new URL("../..", import.meta.url));

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

let server: Server;
let baseUrl: string;

test.beforeAll(async () => {
  if (!existsSync(join(root, "dist/cli/index.js")) || !existsSync(join(root, "dist/viewer/index.html"))) {
    execFileSync("npm", ["run", "build"], { cwd: root, stdio: "ignore" });
  }
  const site = mkdtempSync(join(tmpdir(), "serd-e2e-"));
  execFileSync(
    "node",
    [join(root, "dist/cli/index.js"), "generate", "--from-json", "schema.json", "--out", site],
    { cwd: join(root, "examples/fictional"), stdio: "ignore" },
  );

  server = createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    const rel = normalize(pathname === "/" ? "index.html" : pathname.slice(1));
    try {
      const data = await readFile(join(site, rel));
      res.setHeader("Content-Type", MIME[extname(rel)] ?? "application/octet-stream");
      res.end(data);
    } catch {
      res.statusCode = 404;
      res.end("not found");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no server port");
  baseUrl = `http://localhost:${address.port}/`;
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test("renders the overview and opens the detail panel", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.text().includes("favicon")) errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err)));

  await page.goto(baseUrl);

  // header + footer status strip
  await expect(page.locator("header")).toContainText("23 tables");
  await expect(page.locator("header")).toContainText("31 FKs");
  await expect(page.locator("header")).toContainText("example-ai");

  // 23 table cards on the diagram (cards carry a `id · label` tooltip)
  await expect(page.locator('div[title*=" · "]')).toHaveCount(23);

  // click `projects` → detail panel with columns and incoming FKs
  await page.locator('div[title^="projects"]').click();
  const panel = page.locator("aside").last();
  await expect(panel).toContainText("projects · 5 cols");
  await expect(panel).toContainText("organization_id");
  await expect(panel).toContainText("Referenced by (3)");

  // FK link navigates to the referenced table
  await panel.getByText("→ organizations").click();
  await expect(panel).toContainText("organizations ·");

  expect(errors).toEqual([]);
});
