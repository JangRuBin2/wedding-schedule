import { expect, test, type Page } from "@playwright/test";
import { tinyPng } from "../support/files";
import { fakePdf, fileLink, type FileSpec } from "../support/money";
import { gotoPage } from "../support/app";
import { createCouple, createEvent, loginAs, sql } from "../support/seed";

/** 이벤트 첨부: 수정 화면에서 바로 올리고 지우고, 상세 화면에서 보고 내려받는다 */

const MB = 1024 * 1024;
const gotoEdit = (page: Page, eventId: string) => gotoPage(page, `/events/${eventId}/edit`, "이벤트 수정");
/** 버튼을 눌러 파일 선택창으로 고르기 (선택창이 뜨는 게 화면 준비가 끝난 신호) */
const pick = async (page: Page, files: FileSpec[]): Promise<void> => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "+ 파일 첨부" }).click();
  await (await chooser).setFiles(files);
};
const deleteButton = (page: Page, name: string) => page.getByRole("button", { name: `${name} 삭제` });
const problem = (page: Page) => page.locator("#files [role=alert]");
const rows = (eventId: string) => sql<{ id: string; name: string; scope: string; ready: boolean; createdBy: string }>(`SELECT id, name, scope, ready, "createdBy" FROM "Receipt" WHERE "eventId" = $1`, [eventId]);

test("딱 5MB PDF 는 올라가고, 상세에서 보고 내려받고, 확인한 뒤 지우면 파일도 사라진다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  const event = await createEvent(couple, "웨딩홀 계약");
  const pdf = fakePdf("웨딩홀 견적서.pdf", 5 * MB);

  await gotoEdit(page, event.id);
  await expect(page.getByText("PDF · 엑셀 · 한글 · 워드 · 이미지 · 파일당 최대 5MB")).toBeVisible();
  await pick(page, [pdf]);
  await expect(deleteButton(page, pdf.name)).toBeEnabled({ timeout: 60_000 });
  const [row] = await rows(event.id);
  expect(row).toMatchObject({ name: pdf.name, scope: "event", ready: true, createdBy: "민준" });

  await gotoPage(page, `/events/${event.id}`, "웨딩홀 계약");
  await expect(fileLink(page, pdf.name)).toBeVisible();
  await expect(page.getByText(/^PDF · 5\.0MB · \d+월 \d+일/)).toBeVisible();
  const open = await context.request.get(`/api/receipts/${row.id}`);
  expect(open.headers()["content-disposition"]).toMatch(/^inline/);
  const save = await context.request.get(`/api/receipts/${row.id}?download=1`);
  expect(save.headers()["content-disposition"]).toMatch(/^attachment/);
  expect((await save.body()).equals(pdf.buffer)).toBe(true);

  await gotoEdit(page, event.id);
  page.once("dialog", (d) => d.dismiss());
  await deleteButton(page, pdf.name).click();
  await expect(deleteButton(page, pdf.name)).toBeEnabled();
  expect(await rows(event.id)).toHaveLength(1);
  page.once("dialog", (d) => d.accept());
  await deleteButton(page, pdf.name).click();
  await expect(deleteButton(page, pdf.name)).toHaveCount(0);
  expect(await rows(event.id)).toHaveLength(0);
  expect((await context.request.get(`/api/receipts/${row.id}`)).status()).toBe(404);
});

test("이미지는 원본 그대로 저장되고 미리보기·크게 보기로 열린다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  const event = await createEvent(couple, "드레스 투어");
  await gotoEdit(page, event.id);
  await pick(page, [{ name: "드레스.png", mimeType: "image/png", buffer: tinyPng }]);
  await expect(deleteButton(page, "드레스.png")).toBeEnabled({ timeout: 60_000 });
  const [row] = await rows(event.id);
  const full = await context.request.get(`/api/receipts/${row.id}`);
  expect(full.headers()["content-type"]).toBe("image/png");
  expect((await full.body()).equals(tinyPng)).toBe(true);
  expect((await context.request.get(`/api/receipts/${row.id}?size=thumb`)).headers()["content-type"]).toBe("image/jpeg");

  await gotoPage(page, `/events/${event.id}`, "드레스 투어");
  await page.getByRole("link", { name: "드레스.png", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/receipts/${row.id}$`));
  await expect(page.getByRole("img", { name: "드레스.png" })).toBeVisible();
  await expect(page.getByRole("link", { name: "‹ 드레스 투어" })).toBeVisible();
});

test("5MB 초과·미허용 형식·내용이 다른 파일은 막고 아무것도 남기지 않는다", async ({ page, context }) => {
  const couple = await createCouple();
  await loginAs(context, couple.owner);
  const event = await createEvent(couple, "청첩장");
  await gotoEdit(page, event.id);
  await pick(page, [fakePdf("초과.pdf", 5 * MB + 1), { name: "묶음.zip", mimeType: "application/zip", buffer: Buffer.from("PK") }]);
  await expect(problem(page)).toContainText("초과.pdf: 파일당 최대 5MB까지 첨부할 수 있어요 (현재 5.1 MB)");
  await expect(problem(page)).toContainText("묶음.zip: 이 형식은 첨부할 수 없어요");
  // 브라우저 검사는 통과하지만 서버가 내용을 보고 거절 → 올리다 만 행도 지움
  await pick(page, [{ name: "가짜.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ not a pdf") }]);
  await expect(problem(page)).toContainText("가짜.pdf: 확장자와 파일 내용이 달라요", { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "+ 파일 첨부" })).toBeEnabled();
  expect(await rows(event.id)).toHaveLength(0);
});

test("브라우저 검사를 건너뛰어도 서버가 크기와 남의 이벤트를 막는다", async ({ page, context }) => {
  const couple = await createCouple();
  const other = await createCouple();
  await loginAs(context, couple.owner);
  const event = await createEvent(couple, "예물");
  const theirs = await createEvent(other, "남의 이벤트");
  await gotoEdit(page, event.id);

  let rewrite = (body: string) => body;
  await page.route(`**/events/${event.id}/edit*`, (route) => {
    const body = route.request().postData();
    return body?.includes('"견적.pdf"') ? route.continue({ postData: rewrite(body) }) : route.continue();
  });
  const pdf = fakePdf("견적.pdf", 1000);
  rewrite = (b) => b.replace('"size":1000', `"size":${5 * MB + 1}`);
  await pick(page, [pdf]);
  await expect(problem(page)).toContainText("현재 5.1 MB", { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "+ 파일 첨부" })).toBeEnabled();
  rewrite = (b) => b.replace(event.id, theirs.id);
  await pick(page, [pdf]);
  await expect(problem(page)).toContainText("지워진 이벤트예요", { timeout: 60_000 });
  expect([...(await rows(event.id)), ...(await rows(theirs.id))]).toHaveLength(0);
});
