import { expect, test } from "@playwright/test";
import { gotoPage } from "../support/app";
import { createCouple, loginAs } from "../support/seed";

test("마이에서 '사용 매뉴얼'을 누르면 매뉴얼이 열리고 PDF를 받을 수 있다", async ({ page, context }) => {
  await loginAs(context, (await createCouple()).owner);
  await gotoPage(page, "/settings", "마이");
  await page.getByRole("link", { name: "사용 매뉴얼" }).click();
  await expect(page).toHaveURL(/\/manual$/);
  await expect(page.getByRole("heading", { name: "봄날을 처음 켰어요" })).toBeVisible();
  await expect(page.getByRole("link", { name: /PDF로 받기/ }).first()).toHaveAttribute("href", "/manual/bomnal-manual.pdf");
});
