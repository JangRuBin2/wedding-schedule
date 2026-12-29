import { expect, test } from "@playwright/test";
import { cookieHeader, createCouple, createEvent, createEventFile, createExpense, createNote, createReceiptFile, createScopedFile, createTask } from "../support/seed";

/**
 * 커플 격리: 다른 커플 데이터의 주소를 알아도 보이지 않는다.
 * 화면은 스트리밍이라 '찾을 수 없음'도 200 으로 올 수 있어서, 상태 코드가 아니라 **본문에 남의 내용이 없는지**로 본다
 */

test("다른 커플의 이벤트·결제·메모·첨부는 주소를 알아도 안 보인다", async ({ request }) => {
  const mine = await createCouple({ names: ["가", "나"] });
  const theirs = await createCouple({ names: ["다", "라"] });
  const event = await createEvent(theirs, "남의 비밀 이벤트");
  const expense = await createExpense(theirs, "남의 비밀 결제", { amount: 777_000 });
  const note = await createNote(theirs, "남의 비밀 메모");
  const receipt = await createReceiptFile(expense.id, "남의계약서.pdf", Buffer.from([1, 2, 3]));
  const eventFile = await createEventFile(event.id, "남의견적서.pdf", Buffer.from([1, 2, 3]));
  const task = await createTask(event.id, "남의 비밀 할 일");
  const taskFile = await createScopedFile("task", task.id, "남의할일.pdf", Buffer.from([1, 2, 3]));
  const noteFile = await createScopedFile("note", note.id, "남의메모.pdf", Buffer.from([1, 2, 3]));
  const files = [receipt, eventFile, taskFile, noteFile];
  const as = { headers: cookieHeader(mine.owner) };

  for (const [path, secret] of [
    [`/events/${event.id}`, "남의 비밀 이벤트"],
    [`/events/${event.id}/edit`, "남의 비밀 이벤트"],
    [`/expenses/${expense.id}`, "남의 비밀 결제"],
    [`/expenses/${expense.id}/edit`, "남의 비밀 결제"],
    [`/notes/${note.id}`, "남의 비밀 메모"],
    [`/tasks/${task.id}/edit`, "남의 비밀 할 일"],
    ["/?date=2027-01-01", "남의 비밀 결제"],
    ["/events", "남의 비밀 이벤트"],
    ["/expenses", "남의 비밀 결제"],
    ["/budget", "남의 비밀 결제"],
    ["/notes", "남의 비밀 메모"],
  ]) {
    const html = await (await request.get(path, as)).text();
    expect(html, path).not.toContain(secret);
  }
  for (const f of files) {
    expect((await request.get(`/api/receipts/${f.id}`, as)).status()).toBe(404);
    expect((await request.get(`/api/receipts/${f.id}?download=1`, as)).status()).toBe(404);
    expect((await request.get(`/api/receipts/${f.id}`, { maxRedirects: 0 })).status(), "로그인 안 함").not.toBe(200);
  }

  // 같은 주소를 주인이 열면 보인다 (위 확인이 '아무것도 안 보여서' 통과한 게 아님)
  const own = { headers: cookieHeader(theirs.owner) };
  expect(await (await request.get(`/expenses/${expense.id}`, own)).text()).toContain("남의 비밀 결제");
  expect(await (await request.get(`/events/${event.id}`, own)).text()).toContain("남의견적서.pdf");
  for (const f of files) expect((await request.get(`/api/receipts/${f.id}`, own)).status()).toBe(200);
});
