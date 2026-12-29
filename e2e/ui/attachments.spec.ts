import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { tinyJpeg } from "../support/files";
import { attachFiles, attachmentTiles, clickSaveExpense, fakePdf, fileLink, fillNewExpense, formError, gotoNewExpense } from "../support/money";
import { createCouple, createExpense, createOldReceiptImage, loginAs, sql } from "../support/seed";

/** 결제 첨부: 문서·이미지 5MB 까지. 큰 파일은 2MB 조각으로 나눠 올린다 (이벤트 첨부는 event-attachments.spec.ts) */

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

test("5MB 가까운 PDF 도 그대로 올라가고, 내려받으면 같은 파일", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  const pdf = fakePdf("드레스 계약서.pdf", 4_800_000);

  await gotoNewExpense(page);
  await fillNewExpense(page, "드레스", [{ amount: "1500000" }]);
  await attachFiles(page, [pdf]);
  await expect(attachmentTiles(page)).toHaveCount(1);
  await clickSaveExpense(page, "드레스");

  const link = fileLink(page, "드레스 계약서.pdf");
  await expect(link).toBeVisible();
  const res = await context.request.get((await link.getAttribute("href"))!);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/pdf");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(sha(await res.body())).toBe(sha(pdf.buffer));
});

test("5MB 넘는 파일과 모르는 형식은 고를 때 바로 막는다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  await gotoNewExpense(page);
  await attachFiles(page, [fakePdf("너무큼.pdf", 6_000_000), { name: "실행.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("MZ") }]);
  await expect(formError(page)).toContainText("너무큼.pdf: 파일당 최대 5MB까지 첨부할 수 있어요 (현재 5.8 MB)");
  await expect(formError(page)).toContainText("실행.exe: 이 형식은 첨부할 수 없어요");
  await expect(attachmentTiles(page)).toHaveCount(0);
});

test("예전 증빙 이미지는 그대로 보이고, 빼기는 확인한 뒤 저장할 때 지워진다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  const expense = await createExpense(couple, "스냅");
  const old = await createOldReceiptImage(expense.id, tinyJpeg);

  await page.goto(`/expenses/${expense.id}`);
  await expect(page.getByRole("link", { name: "전액 증빙 1", exact: true })).toBeVisible();
  await expect(page.locator(`img[src="/api/receipts/${old.id}?size=thumb"]`)).toHaveJSProperty("naturalWidth", 1);
  await page.goto(`/receipts/${old.id}`);
  await expect(page.getByRole("img", { name: "스냅 증빙" })).toBeVisible();

  await page.goto(`/expenses/${expense.id}/edit`);
  await expect(attachmentTiles(page)).toHaveCount(1);
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("button", { name: "전액 증빙 빼기" }).click();
  await expect(attachmentTiles(page)).toHaveCount(1);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "전액 증빙 빼기" }).click();
  await expect(attachmentTiles(page)).toHaveCount(0);
  await clickSaveExpense(page, "스냅");
  expect(await sql(`SELECT id FROM "Receipt" WHERE id = $1`, [old.id])).toHaveLength(0);
});
