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
    // Full Chromium asks for a favicon; the 404 names it only in the location.
    const favicon = msg.text().includes("favicon") || msg.location().url.endsWith("/favicon.ico");
    if (msg.type() === "error" && !favicon) errors.push(msg.text());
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

test("opens the table named in the URL and keeps the URL in sync", async ({ page }) => {
  await page.goto(baseUrl + "#table=usage_logs");
  const panel = page.locator("aside").last();
  await expect(panel).toContainText("usage_logs ·");

  await page.locator('div[title^="projects"]').click();
  await expect(panel).toContainText("projects · 5 cols");
  expect(new URL(page.url()).hash).toBe("#table=projects");

  await page.goBack();
  await expect(panel).toContainText("usage_logs ·");

  await page.locator('span[title="Close"]').click();
  await expect(panel).not.toContainText("usage_logs ·");
  expect(new URL(page.url()).hash).toBe("");
});

test("search finds tables by column name", async ({ page }) => {
  await page.goto(baseUrl);
  const sidebar = page.locator("aside").first();
  await page.getByPlaceholder("Search tables and columns…").fill("email");
  await expect(sidebar.locator(".tbl-item")).toHaveCount(1);
  await expect(sidebar.locator(".tbl-item")).toContainText("users");
  await expect(sidebar.locator(".col-hits")).toHaveText("email");
});

test("downloads the diagram as SVG and PNG", async ({ page }) => {
  await page.goto(baseUrl);
  await expect(page.locator('div[title^="projects"]')).toBeVisible();

  const [svg] = await Promise.all([page.waitForEvent("download"), page.getByText("SVG", { exact: true }).click()]);
  expect(svg.suggestedFilename()).toBe("starup-example-ai.svg");
  const svgText = await readFile((await svg.path())!, "utf8");
  expect(svgText).toContain("<svg ");
  expect(svgText).toContain("organizations");

  const [png] = await Promise.all([page.waitForEvent("download"), page.getByText("PNG", { exact: true }).click()]);
  expect(png.suggestedFilename()).toBe("starup-example-ai.png");
  const bytes = await readFile((await png.path())!);
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  expect(bytes.length).toBeGreaterThan(20_000);
});

test("shows indexes, enum values and one-to-one relations in the detail panel", async ({ page }) => {
  await page.goto(baseUrl + "#table=subscriptions");
  const panel = page.locator("aside").last();
  await expect(panel).toContainText("Indexes (1)");
  await expect(panel).toContainText("subscriptions_organization_id_key");
  await expect(panel.locator(".enum-values")).toHaveText("trialing | active | past_due | canceled");
  await expect(panel).toContainText("via organization_id · 1:1");
  await expect(panel).toContainText("via plan_id");
  await expect(panel).not.toContainText("via plan_id · 1:1");
});
