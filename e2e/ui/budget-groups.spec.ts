import { expect, test } from "@playwright/test";
import { gotoPage, waitForHeading } from "../support/app";
import { budgetStat, categoryRow, gotoBudget } from "../support/money";
import { createCouple, createExpense, loginAs, sql } from "../support/seed";

/** 여정: 결혼식·신혼집 예산을 따로 정하고 → 예산 탭에서 분류별로 보고 → 카테고리를 다른 분류로 옮김 */

test("분류마다 예산을 따로 정하고 예산 탭에서 분류별로 본다", async ({ page, context }) => {
  const couple = await createCouple();
  await createExpense(couple, "식대", { amount: 3_000_000, category: "예식" });
  await createExpense(couple, "이사", { amount: 1_000_000, category: "신혼집" });
  await loginAs(context, couple.owner);

  await gotoPage(page, "/budget/edit", "예산 설정");
  await page.getByLabel("결혼식 총예산").fill("3000");
  await page.getByText("신혼집", { exact: true }).first().click();
  await page.getByLabel("신혼집 총예산").fill("10000");
  await expect(page.getByText("13,000만 원")).toBeVisible();
  await page.getByRole("button", { name: "저장" }).click();
  await waitForHeading(page, "예산");

  const total = page.locator("section.hero p.num");
  const groups = page.getByRole("navigation", { name: "예산 분류" });
  await expect(total).toHaveText("1억 3,000만 원");
  await expect(budgetStat(page, "지출")).toHaveText("400만 원");

  await groups.getByRole("link", { name: "결혼식" }).click();
  await expect(total).toHaveText("3,000만 원");
  await expect(budgetStat(page, "지출")).toHaveText("300만 원");
  await expect(budgetStat(page, "잔액")).toHaveText("2,700만 원");
  await expect(categoryRow(page, "신혼집")).toHaveCount(0);
  await expect(page.getByText("이사")).toHaveCount(0);

  await groups.getByRole("link", { name: "신혼집" }).click();
  await expect(total).toHaveText("1억 원");
  await expect(budgetStat(page, "지출")).toHaveText("100만 원");
  await expect(categoryRow(page, "신혼집")).toBeVisible();
  await expect(categoryRow(page, "예식")).toHaveCount(0);
});

test("예산을 정하기 전에도 분류 이름을 바꿀 수 있고, 새 카테고리는 바뀐 분류로 들어간다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  await gotoPage(page, "/budget/edit", "예산 설정");
  const rename = async (to: string) => {
    await page.getByRole("button", { name: "이름 바꾸기" }).click();
    await page.getByLabel(/분류의 새 이름$/).fill(to);
    await page.getByLabel(/분류의 새 이름$/).press("Enter");
  };
  // 이미 있는 이름은 막음
  await rename("신혼집");
  await expect(page.getByText("'신혼집' 분류가 이미 있어요")).toBeVisible();
  await page.getByRole("button", { name: "이름 바꾸기" }).click();
  await rename("본식");
  await expect(page.getByLabel("본식 총예산")).toBeVisible();

  // 작성 화면에서 만든 카테고리도 '결혼식'이 다시 생기지 않고 본식으로
  await gotoPage(page, "/expenses/new", "결제·지출 기록");
  await page.getByRole("button", { name: "+ 카테고리" }).click();
  await page.getByLabel("새 카테고리 이름").fill("혼수");
  await page.getByLabel("새 카테고리 이름").press("Enter");
  await expect(page.getByRole("radio", { name: "혼수" })).toBeChecked();
  await gotoBudget(page);
  await expect(page.getByRole("navigation", { name: "예산 분류" }).getByRole("link")).toHaveText(["전체", "본식", "신혼집"]);
  const rows = await sql<{ g: string }>(`SELECT DISTINCT "budgetGroup" g FROM "Category" WHERE "coupleId" = $1 AND name <> '신혼집'`, [couple.id]);
  expect(rows).toEqual([{ g: "본식" }]);
});

test("새 분류를 만들어 카테고리를 가져오면 금액이 따라오고, 새 카테고리는 보고 있는 분류에 들어간다", async ({ page, context }) => {
  const couple = await createCouple();
  await sql(`UPDATE "Category" SET budget = 9000000 WHERE "coupleId" = $1 AND name = '신혼여행'`, [couple.id]);
  await sql(`UPDATE "Category" SET budget = 8800000 WHERE "coupleId" = $1 AND name = '예식'`, [couple.id]);
  await loginAs(context, couple.owner);

  await gotoBudget(page);
  await page.getByRole("navigation", { name: "예산 분류" }).getByRole("link", { name: "결혼식" }).click();
  await expect(page).toHaveURL(/group=/);
  await page.getByRole("link", { name: "예산 설정", exact: true }).click();
  await waitForHeading(page, "예산 설정");
  await expect(page.getByLabel("결혼식 총예산")).toHaveValue("1,780");
  await page.getByRole("button", { name: "+ 분류" }).click();
  await page.getByLabel("새 분류 이름").fill("여행");
  await page.getByLabel("새 분류 이름").press("Enter");
  await page.getByLabel("다른 분류에서 가져오기").selectOption({ label: "신혼여행" });
  await expect(page.getByLabel("여행 총예산")).toHaveValue("900");
  await page.getByLabel("새 카테고리 이름").fill("여권");
  await page.getByLabel("새 카테고리 이름").press("Enter");
  await expect(page.getByLabel("여권 금액")).toHaveValue("0");
  await page.getByRole("button", { name: "저장" }).click();
  await waitForHeading(page, "예산");

  const total = page.locator("section.hero p.num");
  await expect(total).toHaveText("900만 원");
  const rows = await sql<{ name: string; budgetGroup: string; budget: number }>(
    `SELECT name, "budgetGroup", budget FROM "Category" WHERE "coupleId" = $1 AND name IN ('신혼여행','여권','예식') ORDER BY budget`,
    [couple.id],
  );
  expect(rows).toEqual([
    { name: "여권", budgetGroup: "여행", budget: 0 },
    { name: "예식", budgetGroup: "결혼식", budget: 8_800_000 },
    { name: "신혼여행", budgetGroup: "여행", budget: 9_000_000 },
  ]);
  await page.getByRole("navigation", { name: "예산 분류" }).getByRole("link", { name: "전체" }).click();
  await expect(total).toHaveText("1,780만 원");
});

const addGroup = async (page: import("@playwright/test").Page, name: string) => {
  await page.getByRole("button", { name: "분류 추가" }).click();
  await page.getByLabel("새 분류 이름").fill(name);
  await page.getByLabel("새 분류 이름").press("Enter");
};

test("예산 탭의 + 로 분류를 추가하면 바로 그 분류가 열리고 새로 고쳐도 남는다", async ({ page, context }) => {
  const couple = await createCouple();
  await sql(`UPDATE "Category" SET budget = 9000000 WHERE "coupleId" = $1 AND name = '신혼여행'`, [couple.id]);
  await loginAs(context, couple.owner);
  await gotoBudget(page);
  const links = page.getByRole("navigation", { name: "예산 분류" }).getByRole("link");

  await addGroup(page, "신혼집");
  await expect(page.getByText("'신혼집' 분류가 이미 있어요")).toBeVisible();
  await page.getByLabel("새 분류 이름").fill("혼수");
  await page.getByLabel("새 분류 이름").press("Enter");
  await expect(page.getByText("혼수 총예산")).toBeVisible();
  await page.reload();
  await expect(links).toHaveText(["전체", "결혼식", "신혼집", "혼수"]);

  // 같은 이름의 카테고리가 이미 있으면 예산째로 새 분류로 옮겨 온다
  await addGroup(page, "신혼여행");
  await expect(page.getByText("신혼여행 총예산")).toBeVisible();
  await expect(page.locator("section.hero p.num")).toHaveText("900만 원");
});

test("예산 금액과 기록한 결제를 다른 분류로 옮기면 두 분류의 합계만 바뀌고 전체는 그대로다", async ({ page, context }) => {
  const couple = await createCouple();
  const other = await createCouple();
  for (const c of [couple, other]) await sql(`UPDATE "Category" SET budget = 10000000 WHERE "coupleId" = $1 AND name = '예식'`, [c.id]);
  await createExpense(couple, "냉장고", { amount: 2_000_000, category: "예식" });
  await createExpense(couple, "식대", { amount: 3_000_000, category: "예식" });
  // 계약금·잔금으로 묶인 항목은 통째로 옮겨진다
  await sql(`INSERT INTO "ExpenseGroup" (id, "coupleId", title, category, "updatedAt") VALUES ($1,$2,'세탁기','예식',now())`, [`g${couple.id}`, couple.id]);
  for (const label of ["계약금", "잔금"]) {
    const x = await createExpense(couple, `세탁기 ${label}`, { amount: 500_000, category: "예식" });
    await sql(`UPDATE "Expense" SET "groupId" = $1, label = $2 WHERE id = $3`, [`g${couple.id}`, label, x.id]);
  }
  await loginAs(context, couple.owner);

  await gotoBudget(page);
  await page.getByRole("link", { name: "금액 옮기기" }).click();
  await waitForHeading(page, "금액 옮기기");
  await page.getByLabel("어디서").selectOption({ label: "예식" });
  await page.getByLabel("어디로").selectOption({ label: "신혼집" });
  const submit = page.getByRole("button", { name: "옮기기" });
  await expect(submit).toBeDisabled();
  await page.getByLabel("옮길 예산").fill("1001");
  await expect(page.getByText("지금 예산보다 많이 옮길 수 없어요")).toBeVisible();
  await expect(submit).toBeDisabled();
  await page.getByLabel("옮길 예산").fill("400");
  await page.getByRole("checkbox", { name: /냉장고/ }).check();
  await page.getByRole("checkbox", { name: /세탁기.*100만 원/ }).check();
  await submit.click();
  await waitForHeading(page, "예산");

  const total = page.locator("section.hero p.num");
  const groups = page.getByRole("navigation", { name: "예산 분류" });
  await expect(total).toHaveText("1,000만 원");
  await expect(budgetStat(page, "지출")).toHaveText("600만 원");
  await groups.getByRole("link", { name: "신혼집" }).click();
  await expect(total).toHaveText("400만 원");
  await expect(budgetStat(page, "지출")).toHaveText("300만 원");
  await groups.getByRole("link", { name: "결혼식" }).click();
  await expect(total).toHaveText("600만 원");
  await expect(budgetStat(page, "지출")).toHaveText("300만 원");

  expect(await sql(`SELECT category FROM "ExpenseGroup" WHERE id = $1`, [`g${couple.id}`])).toEqual([{ category: "신혼집" }]);
  expect(await sql(`SELECT budget FROM "Category" WHERE "coupleId" = $1 AND name = '예식'`, [other.id])).toEqual([{ budget: 10_000_000 }]);
});
