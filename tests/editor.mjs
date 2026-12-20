import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { readFileSync } from "node:fs";

test("Draw, drop an image, switch paper, save and reopen offline", async (t) => {
  const server = await preview({ preview: { port: 4183, strictPort: true } });
  t.after(() => server.httpServer.close());
  const browser = await chromium.launch({ channel: "msedge" });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => console.log(e.message.slice(0, 250)));
  await page.goto("http://localhost:4183");
  const click = (title) =>
    page.getByTitle(title, { exact: true }).first().click();
  const sheet = page.locator(".paper");
  await page.locator(".excalidraw canvas").first().waitFor();
  await page.waitForFunction(
    () => document.querySelector(".paper").getBoundingClientRect().height < 800,
  );
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/desktop.png" });
  const toolbar = await page.locator(".App-toolbar").first().boundingBox();
  assert.ok(toolbar && toolbar.y >= 0 && toolbar.y < 160);
  const box = await sheet.boundingBox();
  assert.ok(box.width > 300 && box.height < 800);
  const x = box.x + 90,
    y = box.y + 90;
  await page.mouse.click(x, y);
  await page.keyboard.press("r");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 100, { steps: 15 });
  await page.mouse.up();
  const dt = await page.evaluateHandle(
    (bytes) => {
      const dt = new DataTransfer();
      dt.items.add(
        new File([new Uint8Array(bytes)], "test.png", { type: "image/png" }),
      );
      return dt;
    },
    [...readFileSync("public/icon-192.png")],
  );
  await page
    .locator("canvas.excalidraw__canvas.interactive")
    .dispatchEvent("drop", {
      dataTransfer: dt,
      clientX: x + 160,
      clientY: y + 230,
    });
  await page.waitForTimeout(700);
  await page.locator(".settings").click();
  await page.getByText("Grid", { exact: true }).click();
  await click("#fff5d9");
  await click("Close paper settings");
  await click("Add page");
  await page.locator(".settings").click();
  await page.getByText("Ruled", { exact: true }).click();
  await click("Close paper settings");
  await click("Previous page");
  await page.getByText("Saved locally").waitFor();
  const data = await page.evaluate(async () => {
    const req = indexedDB.open("nona-draw");
    return new Promise((resolve) => {
      req.onsuccess = () => {
        const read = req.result
          .transaction("books")
          .objectStore("books")
          .get(1);
        read.onsuccess = () => resolve(JSON.parse(read.result));
      };
    });
  });
  assert.equal(data.pages[0].color, "#fff5d9");
  assert.equal(data.pages[1].pattern, "Ruled");
  assert.deepEqual(data.pages[0].elements.map((e) => e.type).sort(), [
    "image",
    "rectangle",
  ]);
  await click("Delete page");
  await page.getByRole("dialog").getByText("Cancel").click();
  await page.locator(".App-toolbar__extra-tools-trigger").click();
  await page.getByText("Mermaid diagram", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".main-menu-trigger").click();
  await page.getByText("Export image", { exact: true }).first().click();
  const modal = page.getByRole("dialog");
  await modal.getByText("Embed editable scene").click();
  await modal.getByText("3×").click();
  await modal.getByText("Dark mode").click();
  await modal.getByText("Background").click();
  const png = page.waitForEvent("download");
  await modal.getByText("PNG", { exact: true }).click();
  const pngBytes = readFileSync(await (await png).path());
  assert.ok(pngBytes.readUInt32BE(16) > 500);
  assert.ok(pngBytes.includes("tEXt"));
  const corner = await page.evaluate(async (base64) => {
    const img = new Image();
    img.src = "data:image/png;base64," + base64;
    await img.decode();
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, 1, 1).data[3];
  }, pngBytes.toString("base64"));
  assert.equal(corner, 0, "Background off must leave transparent padding");
  await page.keyboard.press("Control+Shift+e");
  await modal.getByText("Embed editable scene").click();
  const svg = page.waitForEvent("download");
  await modal.getByText("SVG", { exact: true }).click();
  assert.match(readFileSync(await (await svg).path(), "utf8"), /payload-start/);
  const saved = page.waitForEvent("download");
  await page.locator(".main-menu-trigger").click();
  await page.getByText("Save a copy (.nona)", { exact: true }).click();
  const path = await (await saved).path();
  await page.locator('input[type=file][accept=".nona"]').setInputFiles(path);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Open", exact: true })
    .click();
  await page.waitForTimeout(600);
  await page.waitForFunction(
    async () =>
      (await navigator.serviceWorker.getRegistration())?.active?.state ===
      "activated",
    null,
    { timeout: 30000 },
  );
  await page.context().setOffline(true);
  await page.reload();
  await page.locator(".settings").filter({ hasText: "Grid" }).waitFor();
  await page.locator(".sidebar-trigger:visible").first().click();
  await page.screenshot({ path: "test-results/library.png" });
  await page.locator(".sidebar .dropdown-menu-button").click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByText("Open", { exact: true }).click();
  await (await chooser).setFiles("public/icon-512.png");
  await page.getByTitle("Insert icon-512.png").waitFor();
  await page.locator(".nd-shelf input").setInputFiles("public/icon-192.png");
  await page.getByTitle("Insert icon-192.png").waitFor();
  await click("Insert icon-512.png");
  await page.getByText("Saved locally").waitFor();
  await page.reload();
  await page.locator(".sidebar-trigger:visible").first().click();
  await click("Images");
  await page.getByTitle("Insert icon-512.png").waitFor();
  await page.reload();
  await page.setViewportSize({ width: 390, height: 820 });
  await page.locator(".nd-aside").waitFor({ state: "hidden" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: "test-results/mobile.png" });
  assert.ok((await sheet.boundingBox()).width <= 390);
  const pdf = page.waitForEvent("download");
  await click("Export PDF");
  assert.match((await pdf).suggestedFilename(), /\.pdf$/);
});
