import { expect, test, type Page } from "@playwright/test";
import { gotoPage, waitForHeading } from "../support/app";
import { tinyPng } from "../support/files";
import { fakePdf, formError, type FileSpec } from "../support/money";
import { clickSaveNote, fillNoteTitle, gotoNewNote } from "../support/notes";
import { createCouple, createEvent, createEventFile, createExpense, createNote, createTask, loginAs, sql } from "../support/seed";

/** 입력·수정·보기 화면이 같은 값을 다룬다: 적은 값이 조용히 사라지지 않고, 저장한 값이 보인다 */

const save = (page: Page) => page.getByRole("button", { name: "저장", exact: true }).click();
/** 버튼을 눌러 파일 선택창으로 고르기 (선택창이 뜨는 게 화면 준비가 끝난 신호) */
const pick = async (page: Page, button: string, files: FileSpec[]): Promise<void> => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: button }).click();
  await (await chooser).setFiles(files);
};
const kind = (page: Page, label: string) => page.locator("label").filter({ has: page.locator('input[name="kind"]'), hasText: label }).click();
const files = (col: string, id: string) => sql<{ name: string; scope: string; ready: boolean }>(`SELECT name, scope, ready FROM "Receipt" WHERE "${col}" = $1`, [id]);

test.beforeEach(({}, info) => info.setTimeout(120_000));

test("이벤트를 추가하면서 사진과 첨부를 같이 올리고, 수정 화면에서도 둘 다 보인다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  await gotoPage(page, "/events/new", "이벤트 추가");
  await pick(page, "이벤트 첨부 더하기", [fakePdf("견적서.pdf", 3_000_000)]);
  await page.locator('input[type="file"][accept="image/*"]').setInputFiles({ name: "a.png", mimeType: "image/png", buffer: tinyPng });
  await page.locator("#event-title").fill("웨딩홀 투어");
  await save(page);
  await waitForHeading(page, "웨딩홀 투어");
  await expect(page.getByRole("link", { name: "견적서.pdf", exact: true })).toBeVisible();
  await expect(page.locator('img[src^="/api/photos/"]')).toHaveCount(1);
  await page.getByRole("link", { name: "수정", exact: true }).click();
  await waitForHeading(page, "이벤트 수정");
  await expect(page.locator('#photos img[src^="/api/photos/"]')).toHaveCount(1);
  await expect(page.getByRole("button", { name: "견적서.pdf 삭제" })).toBeVisible();
  // 날짜 없이 저장했으니 '날짜 미정'이 켜져 있고, 날짜를 고르면 꺼짐
  await expect(page.locator('input[name="undated"]')).toBeChecked();
  await page.locator("#date").fill("2027-03-10");
  await expect(page.locator('input[name="undated"]')).not.toBeChecked();
});

test("저장 뒤 첨부가 실패하면 이벤트를 또 만들지 않고 남은 파일만 다시 다룬다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  await gotoPage(page, "/events/new", "이벤트 추가");
  await pick(page, "이벤트 첨부 더하기", [{ name: "가짜.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ") }]);
  await page.locator("#event-title").fill("상견례");
  await save(page);
  await expect(formError(page)).toContainText("내용은 저장했지만");
  await page.getByRole("button", { name: "남은 파일 1개 다시 올리기" }).click();
  await expect(formError(page)).toContainText("확장자와 파일 내용이 달라요");
  await page.getByRole("button", { name: "남은 파일 없이 마치기" }).click();
  await waitForHeading(page, "상견례");
  expect(await sql(`SELECT id FROM "Event" WHERE "coupleId" = $1`, [couple.id])).toHaveLength(1);
});

test("끝 시간만 적으면 시작 시간을 적으라고 막는다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  await gotoPage(page, "/events/new", "이벤트 추가");
  await expect(async () => {
    await page.getByLabel("끝 시간").fill("");
    await page.getByLabel("끝 시간").fill("15:00");
    await expect(page.getByLabel("시작 시간")).toHaveAttribute("required", "", { timeout: 1000 });
  }).toPass();
  await page.locator("#event-title").fill("촬영");
  await save(page);
  await expect(page.getByLabel("시작 시간")).toBeFocused();
  await page.getByLabel("시작 시간").fill("13:00");
  await save(page);
  await waitForHeading(page, "촬영");
  await expect(page.getByText("오후 1:00 - 오후 3:00")).toBeVisible();
});

test("홈의 추가: 이벤트에 연결하지 않은 계약금·잔금을 한 항목으로 저장하고 캘린더에 보인다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  await gotoPage(page, "/new?date=2027-03-10&kind=due", "추가");
  await page.locator("#expense-title").fill("스튜디오");
  await page.locator("#expense-amount").fill("3000000000");
  await page.getByLabel("계약금 결제자").selectOption("공동");
  await page.locator("#expense-amount-2").fill("700000");
  await page.locator("#expense-date-2").fill("2027-03-20");
  await save(page);
  await expect(formError(page)).toContainText("20억 원까지");
  await page.locator("#expense-amount").fill("300000");
  await save(page);
  await expect(page).toHaveURL(/\/\?date=2027-03-10$/);
  await expect(page.getByText("스튜디오 계약금").first()).toBeVisible();
  await expect(page.getByText("스튜디오 잔금").first()).toBeVisible();
  const rows = await sql<{ groupId: string; payer: string | null }>(`SELECT "groupId", payer FROM "Expense" WHERE "coupleId" = $1 ORDER BY date`, [couple.id]);
  expect(new Set(rows.map((r) => r.groupId)).size).toBe(1);
  expect(rows.map((r) => r.payer)).toEqual(["공동", null]);
});

test("낸 결제에 금액이 빠지면 조용히 버리지 않고 알려 준다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  await gotoPage(page, "/expenses/new", "결제·지출 기록");
  await page.getByRole("button", { name: "잔금 결제 완료" }).click();
  await expect(page.getByRole("button", { name: "잔금 결제 완료" })).toHaveAttribute("aria-pressed", "true");
  await page.locator("#expense-title").fill("플래너");
  await page.locator("#expense-amount").fill("100000");
  await page.locator("#expense-date-2").fill("2027-04-01");
  await save(page);
  await expect(formError(page)).toContainText("잔금: 낸 금액을 적어 주세요");
});

test("할 일: 추가하며 첨부하고, 이벤트 화면에 수가 보이고, 다른 이벤트로 옮기고, 지우면 첨부도 지워진다", async ({ page, context }) => {
  const couple = await createCouple();
  const [a, b] = [await createEvent(couple, "드레스 투어"), await createEvent(couple, "본식 드레스")];
  await loginAs(context, couple.owner);
  await gotoPage(page, "/new?date=2027-03-10", "추가");
  await expect(async () => {
    await kind(page, "할 일");
    await expect(page.locator('input[name="content"]')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await pick(page, "할 일 첨부 더하기", [fakePdf("후보.pdf", 1000)]);
  await page.locator('select[name="eventId"]:visible').selectOption(a.id);
  await page.locator('input[name="content"]').fill("후보 고르기");
  await save(page);
  await expect(page).toHaveURL(/\/\?date=2027-03-10$/);
  await gotoPage(page, `/events/${a.id}`, "드레스 투어");
  await expect(page.getByText(/첨부 1/)).toBeVisible();
  await page.getByRole("link", { name: /후보 고르기/ }).click();
  await waitForHeading(page, "할 일 수정");
  await expect(page.getByRole("button", { name: "후보.pdf 삭제" })).toBeVisible();
  await page.locator('select[name="eventId"]').selectOption(b.id);
  await save(page);
  await waitForHeading(page, "본식 드레스");
  await page.getByRole("link", { name: /후보 고르기/ }).click();
  await waitForHeading(page, "할 일 수정");
  const [t] = await sql<{ id: string }>(`SELECT id FROM "Task" WHERE "eventId" = $1`, [b.id]);
  expect(await files("taskId", t.id)).toEqual([{ name: "후보.pdf", scope: "task", ready: true }]);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "이 할 일 삭제" }).click();
  await waitForHeading(page, "본식 드레스");
  expect(await files("taskId", t.id)).toHaveLength(0);
});

test("할 일을 남의 이벤트로 옮길 수 없다", async ({ page, context }) => {
  const couple = await createCouple();
  const other = await createCouple();
  const theirs = await createEvent(other, "남의 이벤트");
  const mine = await createEvent(couple, "내 이벤트");
  const task = await createTask(mine.id, "내 할 일");
  await loginAs(context, couple.owner);
  await gotoPage(page, `/tasks/${task.id}/edit`, "할 일 수정");
  await page.locator('select[name="eventId"]').evaluate((el: HTMLSelectElement, id) => {
    el.add(new Option("x", id));
    el.value = id;
  }, theirs.id);
  await save(page);
  await waitForHeading(page, "내 이벤트");
  expect(await sql(`SELECT id FROM "Task" WHERE "eventId" = $1`, [mine.id])).toHaveLength(1);
});

test("메모: 쓰면서 첨부하고 보기·수정·목록에서 보인다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  await gotoNewNote(page);
  await fillNoteTitle(page, "하객 명단");
  await pick(page, "메모 첨부 더하기", [{ name: "명단.csv", mimeType: "text/csv", buffer: Buffer.from("이름,연락처\n") }]);
  await clickSaveNote(page, "하객 명단");
  await expect(page.getByRole("link", { name: "명단.csv", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "수정", exact: true }).click();
  await expect(page.getByRole("button", { name: "명단.csv 삭제" })).toBeVisible();
  await gotoPage(page, "/notes", "메모");
  await expect(page.getByText(/첨부 1/)).toBeVisible();
});

test("카테고리 삭제: 확인 창에 같이 지워질 것을 보여 주고, 취소하면 그대로, 확인하면 모두 지운다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  const gone = await createEvent(couple, "드레스 투어");
  const kept = await createEvent(couple, "상견례");
  await sql(`UPDATE "Event" SET category = '스드메' WHERE id = $1`, [gone.id]);
  await createEventFile(gone.id, "계약서.pdf", Buffer.from([1]));
  await createExpense(couple, "드레스", { amount: 1_200_000, category: "스드메" });
  const other = await createExpense(couple, "식대", { category: "예식" });
  await sql(`UPDATE "Expense" SET "eventId" = $1 WHERE id = $2`, [gone.id, other.id]);
  await sql(`UPDATE "Category" SET budget = 5000000 WHERE "coupleId" = $1 AND name = '스드메'`, [couple.id]);
  await createNote(couple, "남을 메모");
  const [cat] = await sql<{ id: string }>(`SELECT id FROM "Category" WHERE "coupleId" = $1 AND name = '스드메'`, [couple.id]);
  const titles = async () => (await sql<{ title: string }>(`SELECT title FROM "Event" WHERE "coupleId" = $1 UNION ALL SELECT title FROM "Expense" WHERE "coupleId" = $1 ORDER BY 1`, [couple.id])).map((r) => r.title).sort();

  await gotoPage(page, `/settings/categories/${cat.id}/edit`, "카테고리 수정");
  const modal = page.getByRole("dialog", { name: /'스드메' 카테고리를 삭제할까요/ });
  await expect(async () => {
    await page.getByRole("button", { name: "이 카테고리 삭제" }).click({ timeout: 1000 });
    await expect(modal).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(modal).toContainText("이벤트 1개 (할 일·사진·첨부 포함)");
  await expect(modal).toContainText("결제·지출 1건 · 120만 원 (첨부 포함)");
  await expect(modal).toContainText("정해 둔 예산 500만 원");
  await modal.getByRole("button", { name: "취소" }).click();
  await expect(modal).toBeHidden();
  expect(await titles()).toHaveLength(4);

  await page.getByRole("button", { name: "이 카테고리 삭제" }).click();
  await modal.getByRole("button", { name: "모두 삭제" }).click();
  await expect(page).toHaveURL(/\/settings\/categories$/);
  // 다른 카테고리의 결제는 연결만 끊기고 남는다
  expect(await titles()).toEqual(["상견례", "식대"].sort());
  expect(await files("eventId", gone.id)).toHaveLength(0);
  expect(await sql(`SELECT id FROM "Event" WHERE id = $1`, [kept.id])).toHaveLength(1);
});

test("이미 있는 카테고리 이름은 오류 화면 대신 안내하고, 적은 이름이 남아 있다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  await gotoPage(page, "/settings/categories/new", "카테고리 추가");
  await page.locator('input[name="name"]').fill("예식");
  await save(page);
  await expect(formError(page)).toContainText("'예식' 카테고리가 이미 있어요");
  await expect(page.locator('input[name="name"]')).toHaveValue("예식");
  await page.locator('input[name="name"]').fill("혼수");
  await save(page);
  await expect(page).toHaveURL(/\/settings\/categories$/);
  await expect(page.getByText("혼수")).toBeVisible();
});

test("결혼식 장소만 적어도 설정과 홈에 보인다", async ({ page, context }) => {
  const couple = await createCouple({ date: null });
  await loginAs(context, couple.owner);
  await gotoPage(page, "/settings/wedding", "결혼식 날짜·장소");
  await page.locator('input[name="place"]').fill("더채플앳청담");
  await save(page);
  await waitForHeading(page, "마이");
  await expect(page.getByRole("link", { name: /결혼식 날짜·장소/ })).toContainText("더채플앳청담");
  await gotoPage(page, "/", /Our Wedding/);
  await expect(page.getByText("더채플앳청담")).toBeVisible();
});
