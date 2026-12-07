import { expect, test } from "@playwright/test";

const batchId = "00000000-0000-4000-8000-000000000010";

test("draft minggu masuk antrian hanya setelah disetujui", async ({ page }) => {
  await page.route("**/api/admin/batches/week", async (route) => {
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        id: batchId,
        weekStart: "2026-12-07",
        status: "draft",
        items: [
          {
            id: "item-1",
            platform: "instagram",
            wibDay: "2026-12-07",
            caption: "Kaos merah. Tautan afiliasi. #iklan",
            status: "draft",
            rejectReason: null,
          },
        ],
      }),
    });
  });
  await page.route(`**/api/admin/batches/${batchId}/approve`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, queued: 1, held: 0 }),
    });
  });
  await page.route(`**/api/admin/batches/${batchId}`, async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: batchId,
        weekStart: "2026-12-07",
        status: "approved",
        items: [
          {
            id: "item-1",
            platform: "instagram",
            wibDay: "2026-12-07",
            caption: "Kaos merah. Tautan afiliasi. #iklan",
            status: "queued",
            rejectReason: null,
          },
        ],
      }),
    });
  });

  await page.goto("/minggu");
  await page.getByRole("button", { name: "Susun draf" }).click();
  await expect(page.getByText("Belum ada yang masuk antrian")).toBeVisible();
  await page.getByRole("button", { name: "Setujui batch" }).click();
  await expect(page.getByRole("status")).toContainText("1 masuk antrian");
  await expect(page.getByText("queued")).toBeVisible();
});

test("antrian X menyediakan tombol salin", async ({ page }) => {
  await page.goto("/antrian");
  await expect(page.getByRole("button", { name: "Salin teks X" })).toBeVisible();
});
