// Copyright 2026 Daniil Kozar. SPDX-License-Identifier: Apache-2.0
import { test, expect, type APIRequestContext } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { readRCPB, writeRCPB } from "@rcpb/codec";
const repo = process.cwd();
const sample = path.join(repo, "examples/vanilla-latte.rcpb");
const golden = path.join(repo, "tests/golden/future-optional.rcpb");
const python =
  process.env.RCPB_PYTHON ??
  (existsSync(path.join(repo, ".venv312/bin/python"))
    ? path.join(repo, ".venv312/bin/python")
    : "python");

// Only the explicitly selected preview origin receives the short-lived local token.
// Protected runs disable traces/report artifacts in playwright.config.ts.
const previewToken = process.env.VERCEL_OIDC_TOKEN;
const previewOrigin = process.env.RCPB_BASE_URL
  ? new URL(process.env.RCPB_BASE_URL).origin
  : null;
const authHeaders =
  previewToken && previewOrigin
    ? { "x-vercel-trusted-oidc-idp-token": previewToken }
    : {};
const siteCSP = JSON.parse(readFileSync(path.join(repo, "vercel.json"), "utf8"))
  .headers.find((rule: { source: string }) => rule.source === "/(.*)")
  .headers.find(
    (header: { key: string }) => header.key === "Content-Security-Policy",
  ).value as string;
test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", async (route) => {
    if (previewToken && previewOrigin) {
      const headers = { ...route.request().headers() };
      if (new URL(route.request().url()).origin === previewOrigin)
        headers["x-vercel-trusted-oidc-idp-token"] = previewToken;
      else delete headers["x-vercel-trusted-oidc-idp-token"];
      await route.continue({ headers });
    } else if (
      !process.env.RCPB_BASE_URL &&
      new URL(route.request().url()).origin === origin &&
      route.request().resourceType() === "document"
    ) {
      const response = await route.fetch();
      await route.fulfill({
        response,
        headers: { ...response.headers(), "content-security-policy": siteCSP },
      });
    } else await route.continue();
  });
});
async function getLocal(request: APIRequestContext, url: string) {
  if (!url.startsWith("/") || url.startsWith("//"))
    throw new Error("Expected a site-local static resource.");
  try {
    return await request.get(url, { headers: authHeaders });
  } catch {
    throw new Error(`Static resource request failed: ${url}`);
  }
}

test("image decompression guard preserves unsafe previews without decoding them", async ({
  page,
}) => {
  const r = readRCPB(readFileSync(sample));
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD0sAAAAASUVORK5CYII=",
    "base64",
  );
  png.writeUInt32BE(20000, 16);
  r.media = [{ ...r.media[0]!, data: new Uint8Array(png) }];
  const bytes = writeRCPB(r);
  await page.goto("/viewer/");
  await page.locator("#recipe-file").setInputFiles({
    name: "large-pixels.rcpb",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(bytes),
  });
  await expect(page.getByRole("status")).toContainText("Recipe opened");
  await expect(page.locator("#recipe-main")).toContainText(
    "8192 pixels per side",
  );
  await expect(page.locator("#recipe-main img")).toHaveCount(0);
  const promise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download .rcpb" }).click();
  const output = await (await promise).path();
  expect(readRCPB(readFileSync(output!)).media[0]!.data).toEqual(
    new Uint8Array(png),
  );
});

test("editor adds and removes ingredients and reorders preparation steps", async ({
  page,
}) => {
  await page.goto("/editor/");
  await page
    .getByRole("button", { name: "Create a recipe", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add ingredient", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Remove New ingredient", exact: true })
    .click();
  await expect(page.getByLabel("Ingredient name", { exact: true })).toHaveCount(
    0,
  );
  await page
    .getByRole("button", { name: "Add preparation step", exact: true })
    .click();
  await page.getByLabel("Step 1", { exact: true }).fill("First");
  await page
    .getByRole("button", { name: "Add preparation step", exact: true })
    .click();
  await page.getByLabel("Step 2", { exact: true }).fill("Second");
  await page
    .getByRole("button", { name: "Move up", exact: true })
    .nth(1)
    .click();
  await expect(page.getByLabel("Step 1", { exact: true })).toHaveValue(
    "Second",
  );
  await page
    .getByRole("button", { name: "Remove step 2", exact: true })
    .click();
  await expect(page.getByLabel("Step 2", { exact: true })).toHaveCount(0);
});
test("real examples open and nutrition coverage stays explicit", async ({
  page,
}) => {
  await page.goto("/viewer/?sample=vanilla-latte");
  await expect(page.getByRole("status")).toContainText("Recipe opened");
  await expect(page.locator("#recipe-main")).toContainText("Vanilla Latte");
  await expect(page.locator(".nutrition-table")).toContainText("partial");
  await expect(page.locator(".nutrition-table")).toContainText("110 kcal");
  await page.locator("#target-servings").fill("2");
  await page.getByRole("button", { name: "Apply serving quantity" }).click();
  await expect(page.getByRole("status")).toContainText("Scaled copy ready");
  await expect(page.locator(".nutrition-table")).toContainText("220 kcal");
});
test("all six bundled binaries and embedded recipes open", async ({ page }) => {
  for (const slug of [
    "espresso",
    "vanilla-latte",
    "vanilla-syrup",
    "chocolate-chip-cookies",
    "latte-with-subrecipe",
    "milk-nutrition-allergens",
  ]) {
    await page.goto(`/viewer/?sample=${slug}`);
    await expect(page.getByRole("status")).toContainText("Recipe opened");
    await expect(page.locator("#file-information")).toContainText(
      "checksums valid",
    );
    if (slug === "latte-with-subrecipe") {
      await expect(page.locator("#recipe-choice")).toBeVisible();
      await page.locator("#recipe-choice").selectOption({ index: 1 });
      await expect(page.locator("#recipe-main")).toContainText(
        "Stored records",
      );
    }
    if (slug === "milk-nutrition-allergens")
      await expect(page.locator("#recipe-main")).toContainText(
        "Allergen declarations",
      );
  }
});
test("create, edit, attach an image, export genuine binary, and reopen it", async ({
  page,
}) => {
  await page.goto("/editor/");
  await page
    .getByRole("button", { name: "Create a recipe", exact: true })
    .click();
  await page.getByLabel("Recipe name", { exact: true }).fill("Test tea 🍵");
  await page
    .getByLabel("Description", { exact: true })
    .fill("Private local file");
  await page.getByLabel("Servings", { exact: true }).fill("2");
  await page
    .getByRole("button", { name: "Add ingredient", exact: true })
    .click();
  await page.getByLabel("Ingredient name", { exact: true }).fill("Water");
  await page.getByLabel("Quantity", { exact: true }).fill("125.125");
  await page.getByLabel("Unit", { exact: true }).selectOption("ml");
  await page
    .getByRole("button", { name: "Add preparation step", exact: true })
    .click();
  await page.getByLabel("Step 1", { exact: true }).fill("Warm the water.");
  await page.getByLabel("Duration (seconds)", { exact: true }).fill("45");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD0sAAAAASUVORK5CYII=",
    "base64",
  );
  await page
    .getByLabel("Attach PNG, JPEG, or WebP (up to 4 MiB)")
    .setInputFiles({ name: "pixel.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("status")).toContainText("Image attached");
  await page.getByLabel("Image caption").fill("A small test image");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download .rcpb" }).click();
  const download = await downloadPromise;
  const output = await download.path();
  expect(output).toBeTruthy();
  const bytes = readFileSync(output!);
  expect(bytes.subarray(0, 4).toString()).toBe("RCPB");
  const decoded = readRCPB(bytes);
  expect(decoded.name).toBe("Test tea 🍵");
  expect(decoded.ingredients[0]!.quantity).toBe("125.125");
  expect(decoded.steps[0]!.duration_seconds).toBe(45n);
  expect(decoded.media[0]!.data).toEqual(new Uint8Array(png));
  const report = execFileSync(python, ["tools/interop.py", "read", output!], {
    cwd: repo,
    encoding: "utf8",
  });
  expect(report).toContain("Test tea");
  await page.locator("#recipe-file").setInputFiles(output!);
  await expect(page.getByRole("status")).toContainText("Recipe opened");
  await expect(page.getByLabel("Recipe name", { exact: true })).toHaveValue(
    "Test tea 🍵",
  );
});
test("unknown optional payload survives browser editing and binary export", async ({
  page,
}) => {
  await page.goto("/editor/");
  await page.locator("#recipe-file").setInputFiles(golden);
  await expect(page.getByRole("status")).toContainText("Recipe opened");
  await expect(page.locator("#preservation-note")).toBeVisible();
  await page
    .getByLabel("Recipe name", { exact: true })
    .fill("Future file edited");
  const promise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download .rcpb" }).click();
  const out = await (await promise).path();
  const after = readRCPB(readFileSync(out!)),
    before = readRCPB(readFileSync(golden));
  expect(after.unknown_sections).toEqual(before.unknown_sections);
  expect(after.format_minor).toBe(3);
  expect(after.name).toBe("Future file edited");
});
test("malformed files, oversized files, and invalid draft numbers fail clearly", async ({
  page,
}) => {
  await page.goto("/viewer/");
  await page.locator("#recipe-file").setInputFiles({
    name: "broken.rcpb",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("not a recipe"),
  });
  await expect(page.getByRole("status")).toHaveAttribute("data-kind", "error");
  await expect(page.locator("#recipe-content")).toBeHidden();
  await page.locator("#recipe-file").setInputFiles({
    name: "large.rcpb",
    mimeType: "application/octet-stream",
    buffer: Buffer.alloc(16 * 1024 * 1024 + 1),
  });
  await expect(page.getByRole("status")).toContainText("16 MiB");
  await page.goto("/editor/?sample=vanilla-latte");
  await expect(page.getByRole("status")).toContainText("Recipe opened");
  await page.getByLabel("Servings", { exact: true }).fill("0.1234567891");
  await page.getByRole("button", { name: "Download .rcpb" }).click();
  await expect(page.getByRole("status")).toHaveAttribute("data-kind", "error");
  await page
    .getByLabel("Preparation time (seconds)", { exact: true })
    .fill("-1");
  await page
    .getByRole("button", { name: "Add ingredient", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Correct the highlighted",
  );
  await expect(
    page.getByLabel("Preparation time (seconds)", { exact: true }),
  ).toHaveValue("-1");
});
test("drop import stays local and recipe text is inert", async ({ page }) => {
  const requests: { url: string; method: string }[] = [],
    consoleMessages: string[] = [];
  page.on("request", (r) =>
    requests.push({ url: r.url(), method: r.method() }),
  );
  page.on("console", (m) => consoleMessages.push(m.text()));
  await page.goto("/viewer/");
  const r = readRCPB(readFileSync(sample));
  r.name = "<img src=x onerror=alert(1)> PRIVATE_RECIPE";
  r.source = "javascript:alert(1)";
  const bytes = writeRCPB(r);
  const dt = await page.evaluateHandle((data) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array(data)], "private.rcpb", {
        type: "application/octet-stream",
      }),
    );
    return transfer;
  }, Array.from(bytes));
  await page.locator("#dropzone").dispatchEvent("drop", { dataTransfer: dt });
  await expect(page.getByRole("status")).toContainText("Recipe opened");
  await expect(page.locator("#recipe-main")).toContainText("PRIVATE_RECIPE");
  await expect(page.locator('#recipe-main img[src="x"]')).toHaveCount(0);
  expect(requests.filter((r) => r.method !== "GET")).toEqual([]);
  expect(
    requests.filter(
      (r) =>
        !r.url.startsWith(new URL(page.url()).origin) &&
        !r.url.startsWith("blob:") &&
        !r.url.startsWith("data:"),
    ),
  ).toEqual([]);
  expect(consoleMessages.join("\n")).not.toContain("PRIVATE_RECIPE");
  expect(
    await page.evaluate(() => ({
      local: localStorage.length,
      session: sessionStorage.length,
    })),
  ).toEqual({ local: 0, session: 0 });
});
test("navigation, documentation, downloads, and accessibility", async ({
  page,
  request,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const visited = new Set<string>();
  for (const pathname of [
    "/",
    "/docs/",
    "/docs/specification/",
    "/examples/",
    "/viewer/",
    "/editor/?sample=vanilla-latte",
  ]) {
    await page.goto(pathname);
    if (pathname === "/") {
      await page.getByRole("button", { name: "META", exact: true }).click();
      await expect(page.locator('[data-preview-panel="META"]')).toBeVisible();
      await page.getByRole("button", { name: "INGR", exact: true }).click();
    }
    if (pathname.includes("sample="))
      await expect(page.getByRole("status")).toContainText("Recipe opened");
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      result.violations,
      JSON.stringify(
        result.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
      ),
    ).toEqual([]);
    for (const href of await page
      .locator('a[href^="/"]')
      .evaluateAll((links) => links.map((a) => a.getAttribute("href")!))) {
      const url = href.split("#")[0]!;
      if (visited.has(url)) continue;
      visited.add(url);
      const response = await getLocal(request, url);
      expect(response.status(), url).toBe(200);
    }
  }
  const download = await getLocal(request, "/downloads/SPEC.md");
  expect(await download.text()).toBe(
    readFileSync(path.join(repo, "SPEC.md"), "utf8"),
  );
  expect((await getLocal(request, "/downloads/rcpb-codec.tgz")).status()).toBe(
    200,
  );
});
test("responsive pages have no horizontal overflow and mobile menu is keyboard accessible", async ({
  page,
  browserName,
}) => {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of [
      "/",
      "/docs/specification/",
      "/examples/",
      "/viewer/?sample=latte-with-subrecipe",
      "/editor/?sample=vanilla-latte",
    ]) {
      await page.goto(route);
      if (route.includes("sample="))
        await expect(page.getByRole("status")).toContainText("Recipe opened");
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${width} ${route}`,
      ).toBe(true);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  // Safari uses Option+Tab to include links when full keyboard access is off.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});
