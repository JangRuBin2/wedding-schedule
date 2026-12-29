import { expect, test } from "@playwright/test";
import { gotoPage, waitForHeading } from "../support/app";
import { attachFiles, clickSaveExpense, fillNewExpense, gotoBudget, gotoNewExpense, payCard } from "../support/money";
import { createCouple, createExpense, loginAs, sql } from "../support/seed";

test("결제마다 결제자를 고르면 예산 탭에서 결제자별 지출과 예정이 나뉘어 보인다", async ({ page, context }) => {
  const couple = await createCouple();
  await createExpense(couple, "부케", { amount: 100_000 });
  await loginAs(context, couple.owner);
  await gotoNewExpense(page);
  await fillNewExpense(page, "스튜디오", [{ amount: "300000" }, { n: 2, amount: "700000", date: "2030-01-05" }]);
  await page.getByLabel("계약금 결제자", { exact: true }).selectOption("지은");
  await page.getByLabel("잔금 결제자", { exact: true }).selectOption({ label: "직접 입력" });
  await page.getByLabel("잔금 결제자 이름").fill("부모님");
  await clickSaveExpense(page, "스튜디오");
  await expect(payCard(page, "계약금")).toContainText("결제자 지은");

  await gotoBudget(page);
  const rows = page.locator("section").filter({ has: page.getByRole("heading", { name: "결제자별" }) }).getByRole("listitem");
  await expect(rows).toHaveText([/지은.*지출 30만 원$/, /부모님.*지출 0원 · 예정 70만 원$/, /미지정.*지출 10만 원$/]);

  // 이름을 고치면 기록의 결제자도 따라 바뀌고, 직접 적은 이름은 다음에 고를 수 있다
  await gotoPage(page, "/settings/names", /이름/);
  await page.locator('input[name="name2"]').fill("하은");
  await page.getByRole("button", { name: "저장" }).click();
  await waitForHeading(page, "마이");
  await gotoBudget(page);
  await expect(rows.first()).toHaveText(/하은.*30만 원$/);
  await gotoNewExpense(page);
  await expect(page.getByLabel("계약금 결제자", { exact: true }).locator("option")).toHaveText(["미지정", "민준", "하은", "공동", "부모님", "직접 입력"]);
});

test("세로로 긴 캡처를 첨부해도 가로가 줄지 않아 글씨를 읽을 수 있다", async ({ page, context }) => {
  await page.setContent('<div style="width:1080px;height:6000px;font:32px sans-serif">헤어 메이크업 예약 안내</div>');
  const buffer = await page.screenshot({ fullPage: true, clip: { x: 0, y: 0, width: 1080, height: 6000 } });
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  await gotoNewExpense(page);
  await fillNewExpense(page, "헤어 메이크업", [{ amount: "300000" }]);
  await attachFiles(page, [{ name: "capture.png", mimeType: "image/png", buffer }]);
  await clickSaveExpense(page, "헤어 메이크업");
  const thumb = page.locator('main article img[src$="?size=thumb"]');
  await expect.poll(() => thumb.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(400);
  const saved = await sql(`SELECT r.width, r.height FROM "Receipt" r JOIN "Expense" e ON e.id = r."expenseId" WHERE e."coupleId" = $1`, [couple.id]);
  expect(saved).toEqual([{ width: 1080, height: 6000 }]);
});
