"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { addDays, fromTime, fromYmd } from "@/lib/dates";
import { parseWon } from "@/lib/money";
import { checkPlan } from "@/lib/allocate";
import { budgetHref, cleanGroup, defaultGroup, groupOf, groupsOf } from "@/lib/budget-groups";
import { THEME_COOKIE } from "@/lib/theme";
import { blobsOfEvents, deleteBlobs, storeFileToBlob, storePhoto } from "@/lib/photos";
import { cleanName, contentOk, extOf, fileMime, fileProblem, isImageMime, MAX_ATTACHMENTS, type AttachScope } from "@/lib/attach";
import { attachmentBlobsOfEvents, blobsOfExpenses } from "@/lib/receipts";
import { COLOR_PALETTE, FALLBACK_CATEGORY, joinTitle, PART_LABELS } from "@/lib/meta";
import { getCategories, validCategory } from "@/lib/categories";
import { currentSession, getMe, ME_COOKIE } from "@/lib/me";
import { safeBack } from "@/lib/back";
import { currentUser, getCouple, LEGACY_COUPLE, scoped, scopedClient, type ScopedDb } from "@/lib/tenant";
import { kakaoEnabled, SESSION_COOKIE } from "@/lib/session";
import { cleanPayer } from "@/lib/payer";
import { supportAnswer } from "@/lib/support";
import { parseNoteDoc } from "@/lib/note-doc";
import type { Prisma } from "@/generated/prisma/client";
import { EVENT_TEMPLATES, SUGGESTED_TASKS, templateOffset } from "@/lib/templates";

/** 보기 화면은 열 때마다 서버에서 새로 읽지만, 앞뒤로 이동할 때 남는 화면 캐시도 비움 */
function refresh() {
  revalidatePath("/", "layout");
}

const text = (form: FormData, key: string, max: number) => String(form.get(key) ?? "").trim().slice(0, max);

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
/** 저장한 뒤 화면(SaveForm)이 첨부를 붙일 행 id 와 갈 주소 */
type Saved = Result<{ id: string; to: string }>;

/** 작성 화면에서 저장한 뒤 보던 화면으로 (폼의 back 값, 없으면 fallback) */
function goBack(form: FormData, fallback: string): never {
  redirect(safeBack(form.get("back"), fallback));
}

/** 체크 토글: 끝내면 언제·누가, 되돌리면 지움 */
const checkData = async (done: boolean) =>
  done ? { done: false, doneAt: null, doneBy: null } : { done: true, doneAt: new Date(), doneBy: await getMe() };

// ── 시작하기 ──

/** 기본 20개 이벤트 중 아직 없는 것만 만듦 */
async function createTemplateEvents(db: ScopedDb) {
  const have = new Set((await db.event.findMany({ select: { templateKey: true } })).map((e) => e.templateKey));
  // 기본 카테고리를 지웠거나 이름을 바꿨으면 '기타'로
  const names = new Set((await getCategories(db)).map((c) => c.name));
  const data = EVENT_TEMPLATES.filter((t) => !have.has(t.key)).map((t) => ({
    order: t.order,
    title: t.title,
    category: names.has(t.category) ? t.category : FALLBACK_CATEGORY,
    templateKey: t.key,
    hint: t.hint ?? null,
    memo: t.memo ?? null,
  }));
  if (data.length) await db.event.createMany({ data });
  return data.length;
}

/** 결혼식 날짜 기준 추천 일정을 날짜 없는 기본 이벤트에만 채움 */
async function fillTemplateDates(db: ScopedDb, weddingDate: Date) {
  const events = await db.event.findMany({ where: { date: null, templateKey: { not: null } } });
  await db.$transaction(
    events
      .filter((e) => templateOffset(e.templateKey) != null)
      .map((e) => db.event.update({ where: { id: e.id }, data: { date: addDays(weddingDate, templateOffset(e.templateKey)!) } })),
  );
}

const namesFrom = (form: FormData) =>
  [text(form, "name1", 30), text(form, "name2", 30)].filter(Boolean);

/** 초대 링크용 코드 (헷갈리는 글자 0·O·1·I 빼고 8자리) */
function newInviteCode() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => abc[b % abc.length]).join("");
}

/**
 * 시작하기: 커플을 만들고(카카오면 나를 관리자로 넣음) 기본 일정을 채움.
 * 이미 커플이 있으면 홈으로 (두 번 누르거나 초대받은 뒤 들어온 경우)
 */
export async function start(form: FormData) {
  const date = fromYmd(form.get("date"));
  const names = namesFrom(form);
  let coupleId: string;
  if (kakaoEnabled()) {
    const me = await currentUser();
    if (!me) redirect("/login");
    if (me.coupleId) redirect("/");
    const couple = await prisma.couple.create({ data: { date, names, inviteCode: newInviteCode() } });
    // 동시에 두 번 눌러도 커플은 하나만 남게: 내 coupleId 가 비어 있을 때만 연결, 아니면 방금 만든 건 지움
    const { count } = await prisma.user.updateMany({ where: { id: me.id, coupleId: null }, data: { coupleId: couple.id, role: "OWNER" } });
    if (!count) {
      await prisma.couple.delete({ where: { id: couple.id } });
      redirect("/");
    }
    coupleId = couple.id;
  } else {
    await prisma.couple.upsert({
      where: { id: LEGACY_COUPLE },
      create: { id: LEGACY_COUPLE, date, names, inviteCode: newInviteCode() },
      update: { date, names },
    });
    coupleId = LEGACY_COUPLE;
  }
  const db = scopedClient(coupleId);
  await getCategories(db);
  if (form.get("template") !== "no") {
    await createTemplateEvents(db);
    if (date) await fillTemplateDates(db, date);
  }
  refresh();
  redirect("/");
}

/** 지금 커플 (없으면 시작하기로) */
async function myCouple() {
  await scoped();
  return (await getCouple())!;
}

// ── 결혼식 정보 · 우리 둘 ──

export async function saveWedding(form: FormData) {
  const couple = await myCouple();
  const data = { date: fromYmd(form.get("date")), place: text(form, "place", 100) || null };
  await prisma.couple.update({ where: { id: couple.id }, data });
  refresh();
  goBack(form, "/settings");
}

export async function saveNames(form: FormData) {
  const couple = await myCouple();
  const names = namesFrom(form);
  // 이름을 고치면 그 이름으로 적힌 결제자도 같이 바꿈 (둘의 순서만 바꾼 경우는 그대로)
  const renamed = couple.names.flatMap((old, i) => (names[i] && !names.includes(old) && !couple.names.includes(names[i]) ? [{ old, name: names[i] }] : []));
  await prisma.$transaction([
    prisma.couple.update({ where: { id: couple.id }, data: { names } }),
    ...renamed.map((r) => prisma.expense.updateMany({ where: { coupleId: couple.id, payer: r.old }, data: { payer: r.name } })),
  ]);
  refresh();
  goBack(form, "/settings");
}

/** 화면 테마 (이 기기에만). system 이면 쿠키를 지워 기기 설정을 따라감 */
export async function saveTheme(form: FormData) {
  const theme = form.get("theme");
  const jar = await cookies();
  if (theme === "light" || theme === "dark") jar.set(THEME_COOKIE, theme, { maxAge: 365 * 86400, sameSite: "lax", path: "/" });
  else jar.delete(THEME_COOKIE);
  refresh();
  redirect("/settings");
}

/** 비밀번호로 잠글 때 '이 기기는 누구' (체크한 사람 기록용) */
export async function setMe(form: FormData) {
  const name = text(form, "name", 30);
  const jar = await cookies();
  if (name) jar.set(ME_COOKIE, encodeURIComponent(name), { maxAge: 365 * 86400, httpOnly: true, sameSite: "lax", path: "/" });
  else jar.delete(ME_COOKIE);
  refresh();
}

export async function fillDates() {
  const db = await scoped();
  const couple = await myCouple();
  if (!couple.date) return;
  await fillTemplateDates(db, couple.date);
  refresh();
}

export async function addTemplateEvents() {
  const db = await scoped();
  const couple = await myCouple();
  await createTemplateEvents(db);
  if (couple.date) await fillTemplateDates(db, couple.date);
  refresh();
}

// ── 이벤트 ──

/** 이벤트 폼 값. 하루 종일이면 시간을 비움. 메모 칸이 없는 폼이면 메모는 그대로 둠 */
async function eventFields(form: FormData) {
  const allDay = form.get("allDay") === "on";
  const startTime = allDay ? null : fromTime(form.get("startTime"));
  return {
    title: text(form, "title", 100),
    category: await validCategory(form.get("category")),
    date: form.get("undated") === "on" ? null : fromYmd(form.get("date")),
    startTime,
    endTime: startTime ? fromTime(form.get("endTime")) : null,
    place: text(form, "place", 100) || null,
    ...(form.has("memo") ? { memo: text(form, "memo", 5000) || null } : {}),
  };
}

export async function createEvent(form: FormData): Promise<Saved> {
  const db = await scoped();
  const data = await eventFields(form);
  if (!data.title) return { ok: false, error: "제목을 입력해 주세요" };
  const last = await db.event.findFirst({ orderBy: { order: "desc" } });
  const event = await db.event.create({ data: { ...data, order: (last?.order ?? 0) + 1 } });
  refresh();
  // 캘린더의 '추가'에서 왔으면 그 날짜의 캘린더로, 아니면 만든 이벤트로 가서 체크리스트·메모를 이어서 채움
  return { ok: true, id: event.id, to: safeBack(form.get("back"), `/events/${event.id}`) };
}

export async function updateEvent(form: FormData) {
  const db = await scoped();
  const id = text(form, "id", 40);
  const data = await eventFields(form);
  if (!data.title) return;
  await db.event.update({ where: { id }, data });
  refresh();
  redirect(`/events/${id}`);
}

export async function deleteEvent(id: string) {
  const db = await scoped();
  const blobs = [...(await blobsOfEvents(db, [id])), ...(await attachmentBlobsOfEvents(db, [id]))];
  await db.event.delete({ where: { id } });
  await deleteBlobs(blobs);
  refresh();
  redirect("/events");
}

const idList = (ids: unknown) => (Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string").slice(0, 500) : []);

/** 리스트 탭에서 여러 개 골라 지우기 (할 일·사진·첨부도 같이 지워짐. 결제·지출은 남고 연결만 끊김) */
export async function deleteEvents(ids: string[]) {
  const db = await scoped();
  const list = idList(ids);
  if (list.length) {
    const blobs = [...(await blobsOfEvents(db, list)), ...(await attachmentBlobsOfEvents(db, list))];
    await db.event.deleteMany({ where: { id: { in: list } } });
    await deleteBlobs(blobs);
  }
  refresh();
}

/**
 * 리스트 탭에서 끌어서 바꾼 순서 저장. ids = 화면에 보이던 이벤트를 새 순서대로.
 * 카테고리로 걸러 본 상태면 그 이벤트들이 원래 차지하던 순서 자리만 서로 바꿔서, 안 보이던 이벤트 자리는 그대로
 */
export async function reorderEvents(ids: string[]) {
  const db = await scoped();
  const list = [...new Set(idList(ids))];
  if (list.length < 2) return;
  const rows = await db.event.findMany({ where: { id: { in: list } }, select: { id: true, order: true, createdAt: true } });
  if (rows.length !== list.length) return;
  const slots = rows.sort((a, b) => a.order - b.order || a.createdAt.getTime() - b.createdAt.getTime()).map((r) => r.order);
  // 같은 order 가 겹쳐 있으면(옛 데이터) 자리를 1씩 벌려서 순서가 확실히 남게
  for (let i = 1; i < slots.length; i++) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 1;
  await db.$transaction(list.map((id, i) => db.event.update({ where: { id }, data: { order: slots[i] } })));
  refresh();
}

/** 여러 개 골라 완료. 이미 끝난 건 그대로 (끝낸 사람·날짜 유지) */
export async function completeEvents(ids: string[]) {
  const db = await scoped();
  const list = idList(ids);
  if (list.length) await db.event.updateMany({ where: { id: { in: list }, done: false }, data: { done: true, doneAt: new Date(), doneBy: await getMe() } });
  refresh();
}

export async function toggleEvent(id: string) {
  const db = await scoped();
  const event = await db.event.findUnique({ where: { id } });
  if (!event) return;
  await db.event.update({ where: { id }, data: await checkData(event.done) });
  refresh();
}

export async function saveMemo(form: FormData) {
  const db = await scoped();
  const id = text(form, "id", 40);
  await db.event.update({ where: { id }, data: { memo: text(form, "memo", 5000) || null } });
  refresh();
  redirect(`/events/${id}`);
}

// ── 사진 ──

const MAX_PHOTO = 1_500_000; // 줄인 사진 한 장 (보통 200~500KB)
const MAX_THUMB = 200_000;

/** 브라우저에서 줄인 사진(photo)과 미리보기(thumb)를 순서대로 받아 저장. 저장 뒤 이동은 화면에서 */
export async function addPhotos(form: FormData) {
  const db = await scoped();
  const eventId = text(form, "eventId", 40);
  if (!(await db.event.findUnique({ where: { id: eventId }, select: { id: true } }))) throw new Error("이벤트가 없어요");
  const photos = form.getAll("photo").filter((f): f is File => f instanceof File);
  const thumbs = form.getAll("thumb").filter((f): f is File => f instanceof File);
  const ws = form.getAll("w").map(Number);
  const hs = form.getAll("h").map(Number);
  if (!photos.length || photos.length > 6 || thumbs.length !== photos.length) throw new Error("사진은 한 번에 1~6장 올릴 수 있어요");
  for (const [i, f] of photos.entries()) {
    if (f.type !== "image/jpeg" || thumbs[i].type !== "image/jpeg") throw new Error("사진 형식이 맞지 않아요");
    if (f.size > MAX_PHOTO || thumbs[i].size > MAX_THUMB) throw new Error("사진이 너무 커요");
  }
  const me = await getMe();
  // Blob 을 연결했으면 Blob(비공개)에, 아니면 DB 에 (src/lib/photos.ts)
  const data = await Promise.all(
    photos.map(async (f, i) => ({
      eventId,
      mime: "image/jpeg",
      ...(await storePhoto(eventId, f, thumbs[i])),
      width: Math.min(10000, Math.max(1, ws[i] || 1)),
      height: Math.min(10000, Math.max(1, hs[i] || 1)),
      createdBy: me,
    })),
  );
  await db.photo.createMany({ data });
  refresh();
}

export async function deletePhoto(id: string) {
  const db = await scoped();
  const photo = await db.photo.delete({ where: { id }, select: { eventId: true, url: true, thumbUrl: true } });
  await deleteBlobs([photo]);
  refresh();
  redirect(`/events/${photo.eventId}`);
}

// ── 할 일 ──

/** 할 일 추가. 추천 칩을 누르면(pick) 그 내용으로 바로 저장 */
export async function addTask(form: FormData): Promise<Saved> {
  const db = await scoped();
  const eventId = text(form, "eventId", 40);
  const event = await db.event.findUnique({ where: { id: eventId }, include: { _count: { select: { tasks: true } } } });
  if (!event) return { ok: false, error: "이벤트를 골라 주세요" };
  const picked = SUGGESTED_TASKS.find((t) => t.eventKey === event.templateKey && t.content === form.get("pick"));
  const content = picked?.content ?? text(form, "content", 200);
  if (!content) return { ok: false, error: "할 일을 입력해 주세요" };
  const task = await db.task.create({
    data: {
      eventId,
      content,
      section: picked?.section ?? null,
      date: picked ? null : fromYmd(form.get("date")),
      createdBy: await getMe(),
      sortOrder: event._count.tasks,
    },
    select: { id: true },
  });
  refresh();
  return { ok: true, id: task.id, to: safeBack(form.get("back"), `/events/${eventId}`) };
}

/** 이벤트의 추천 할 일 한 번에 넣기. 이미 같은 내용이 있으면 건너뜀 */
export async function addSuggestedTasks(eventId: string) {
  const db = await scoped();
  const event = await db.event.findUnique({ where: { id: eventId }, include: { tasks: true } });
  if (!event?.templateKey) return;
  const have = new Set(event.tasks.map((t) => t.content));
  const me = await getMe();
  const data = SUGGESTED_TASKS.filter((t) => t.eventKey === event.templateKey && !have.has(t.content)).map((t, i) => ({
    eventId,
    section: t.section,
    content: t.content,
    createdBy: me,
    sortOrder: event.tasks.length + i,
  }));
  if (data.length) await db.task.createMany({ data });
  refresh();
}

export async function updateTask(form: FormData) {
  const db = await scoped();
  const content = text(form, "content", 200);
  if (!content) return;
  const id = text(form, "id", 40);
  const before = await db.task.findUnique({ where: { id }, select: { eventId: true } });
  if (!before) return;
  // 다른 이벤트로 옮기기: 우리 커플의 이벤트인지 확인하고 그 이벤트 맨 끝으로
  const eventId = text(form, "eventId", 40);
  const target =
    eventId && eventId !== before.eventId ? await db.event.findUnique({ where: { id: eventId }, select: { id: true, _count: { select: { tasks: true } } } }) : null;
  const task = await db.task.update({
    where: { id },
    data: { content, date: fromYmd(form.get("date")), ...(target ? { eventId: target.id, sortOrder: target._count.tasks } : {}) },
  });
  refresh();
  if (target) redirect(`/events/${target.id}`);
  goBack(form, `/events/${task.eventId}`);
}

export async function deleteTask(id: string, back?: string) {
  const db = await scoped();
  const blobs = await db.receipt.findMany({ where: { taskId: id, url: { not: null } }, select: { url: true, thumbUrl: true } });
  const task = await db.task.delete({ where: { id } });
  await deleteBlobs(blobs);
  refresh();
  redirect(safeBack(back, `/events/${task.eventId}`));
}

export async function toggleTask(id: string) {
  const db = await scoped();
  const task = await db.task.findUnique({ where: { id } });
  if (!task) return;
  await db.task.update({ where: { id }, data: await checkData(task.done) });
  refresh();
}

// ── 결제 (낼 예정 ↔ 냈어요) ──

/**
 * 결제·지출 한 건을 '냈어요' / '아직'으로. 뒤집기가 아니라 원하는 상태를 받음
 * (둘이 같이 쓸 때 상대가 이미 바꾼 걸 다시 뒤집지 않게)
 */
export async function setPaid(id: string, paid: boolean) {
  const db = await scoped();
  if (typeof id !== "string") return;
  const me = await getMe();
  await db.expense.updateMany({
    where: { id, paid: !paid },
    data: paid ? { paid: true, paidAt: new Date(), paidBy: me, updatedBy: me } : { paid: false, paidAt: null, paidBy: null, updatedBy: me },
  });
  refresh();
}

// ── 카테고리 ──

/* ───────── 지출 기록 + 증빙 ───────── */

/**
 * 결제·지출 항목 저장 (작성·수정 화면 둘 다). 항목(이름·카테고리·이벤트) + 결제 칸들(parts JSON: 이름·상태·금액·날짜·메모).
 * id 가 있는 칸은 고치고 없는 칸은 새로 만들고, deleted 에 든 결제는 지움 (그 항목 것만). 모두 한 트랜잭션.
 * removeReceipt 는 이 항목 결제들의 첨부만 지움. 돌려주는 ids 는 보낸 칸 순서 그대로 (화면이 칸마다 첨부를 올리고,
 * 다시 저장할 때 중복으로 안 생기게 기억함).
 * 배포 환경은 서버 에러 메시지를 가려서, 사용자에게 보일 문제는 throw 대신 { ok: false, error } 로 돌려줌
 */
export async function saveExpenseGroup(form: FormData): Promise<Result<{ groupId: string; ids: string[] }>> {
  const db = await scoped();
  const groupId = text(form, "groupId", 40);
  const base = text(form, "title", 60);
  if (!base) return { ok: false, error: "항목을 입력해 주세요" };
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("parts") ?? "[]"));
  } catch {
    raw = null;
  }
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 8) return { ok: false, error: "결제 금액이나 날짜를 하나 이상 적어 주세요" };
  const parts: { id: string; label: string; title: string; amount: number | null; date: Date; paid: boolean; memo: string | null; payer: string | null }[] = [];
  for (const p of raw as Record<string, unknown>[]) {
    const label = (PART_LABELS as readonly string[]).includes(String(p?.label)) ? String(p.label) : "전액";
    const name = label === "전액" ? "결제" : label;
    const rawAmount = String(p?.amount ?? "").slice(0, 30);
    const amount = parseWon(rawAmount);
    const paid = p?.paid !== false;
    const date = fromYmd(p?.date);
    if (rawAmount && !amount) return { ok: false, error: `${name} 금액은 원 단위 숫자로 20억 원까지 입력해 주세요` };
    if (paid && !amount) return { ok: false, error: `낸 ${name}은 금액을 입력해 주세요` };
    if (!date) return { ok: false, error: `${name} ${paid ? "결제일" : "낼 날"}을 골라 주세요` };
    const memo = String(p?.memo ?? "").trim().slice(0, 1000) || null;
    parts.push({ id: typeof p?.id === "string" ? p.id.slice(0, 40) : "", label, title: joinTitle(base, label), amount, date, paid, memo, payer: cleanPayer(p?.payer) });
  }
  const eventId = text(form, "eventId", 40) || null;
  if (eventId && !(await db.event.findUnique({ where: { id: eventId }, select: { id: true } })))
    return { ok: false, error: "고른 이벤트가 없어요. 다시 골라 주세요" };
  if (groupId && !(await db.expenseGroup.findUnique({ where: { id: groupId }, select: { id: true } }))) return { ok: false, error: "지워진 항목이에요" };

  // 고치는 결제·지울 결제는 이 항목 것만 (옛 기록은 아직 항목이 없을 수 있어서 groupId 가 비어 있어도 받음)
  const ids = parts.map((p) => p.id).filter(Boolean);
  const deleted = form.getAll("deleted").map(String).slice(0, 20).filter((id) => !ids.includes(id));
  const mine = { OR: [{ groupId: groupId || "__none__" }, { groupId: null }] };
  const before: { id: string; paid: boolean }[] = ids.length ? await db.expense.findMany({ where: { id: { in: ids }, ...mine }, select: { id: true, paid: true } }) : [];
  if (before.length !== new Set(ids).size) return { ok: false, error: "지워진 결제가 있어요. 새로 고쳐 주세요" };
  const gone: { id: string }[] = deleted.length ? await db.expense.findMany({ where: { id: { in: deleted }, ...mine }, select: { id: true } }) : [];

  const me = await getMe();
  const category = await validCategory(form.get("category"));
  const group = groupId
    ? await db.expenseGroup.update({ where: { id: groupId }, data: { title: base, category, eventId, updatedBy: me }, select: { id: true } })
    : await db.expenseGroup.create({ data: { title: base, category, eventId, createdBy: me, updatedBy: me }, select: { id: true } });

  const allIds = [...ids, ...gone.map((g) => g.id)];
  const remove = form.getAll("removeReceipt").map(String).slice(0, MAX_ATTACHMENTS * 8);
  const removed = remove.length && allIds.length
    ? await db.receipt.findMany({ where: { id: { in: remove }, expenseId: { in: ids } }, select: { id: true, url: true, thumbUrl: true } })
    : [];
  const goneBlobs = gone.length ? await blobsOfExpenses(db, gone.map((g) => g.id)) : [];
  const shared = { groupId: group.id, category, eventId };
  const results = await db.$transaction([
    ...parts.map(({ id, ...p }) => {
      if (!id)
        return db.expense.create({
          data: { ...p, ...shared, createdBy: me, updatedBy: me, ...(p.paid ? { paidAt: new Date(), paidBy: me } : {}) },
          select: { id: true },
        });
      const was = before.find((b) => b.id === id)!;
      // '결제 완료'로 바뀔 때만 낸 때·사람을 새로 남김
      const paidInfo = p.paid ? (was.paid ? {} : { paidAt: new Date(), paidBy: me }) : { paidAt: null, paidBy: null };
      return db.expense.update({ where: { id }, data: { ...p, ...paidInfo, ...shared, updatedBy: me }, select: { id: true } });
    }),
    db.receipt.deleteMany({ where: { id: { in: removed.map((r) => r.id) } } }),
    db.expense.deleteMany({ where: { id: { in: gone.map((g) => g.id) } } }),
  ]);
  await deleteBlobs([...removed, ...goneBlobs]);
  refresh();
  return { ok: true, groupId: group.id, ids: (results.slice(0, parts.length) as { id: string }[]).map((c) => c.id) };
}

/* 첨부 파일 (이벤트·결제·할 일·메모 공통, 문서·이미지): 시작 → 2MB 조각 이어 붙이기 → 끝내기. 실패하면 취소로 올리다 만 것을 지움 */

const CHUNK_MAX = 2_200_000;

/** 파일 첨부 시작: 형식·크기·개수를 확인하고 비어 있는(ready=false) 첨부 행을 만듦. targetId = 붙일 이벤트·결제·할 일·메모 id */
export async function startReceiptFile(scope: AttachScope, targetId: string, file: { name: string; size: number; type: string }): Promise<Result<{ id: string }>> {
  const db = await scoped();
  const name = cleanName(String(file?.name ?? ""));
  const size = Math.floor(Number(file?.size));
  const problem = fileProblem({ name, size, type: String(file?.type ?? "") });
  if (problem) return { ok: false, error: problem };
  const id = String(targetId);
  const one = { where: { id }, select: { id: true } };
  const targets = {
    event: { gone: "지워진 이벤트예요", find: () => db.event.findUnique(one), fk: { eventId: id } },
    budget: { gone: "지워진 결제예요", find: () => db.expense.findUnique(one), fk: { expenseId: id } },
    task: { gone: "지워진 할 일이에요", find: () => db.task.findUnique(one), fk: { taskId: id } },
    note: { gone: "지워진 메모예요", find: () => db.note.findUnique(one), fk: { noteId: id } },
  };
  if (!Object.hasOwn(targets, scope)) return { ok: false, error: "첨부할 곳을 찾지 못했어요" };
  const { gone, find, fk: target } = targets[scope];
  if (!(await find())) return { ok: false, error: gone };
  // 중간에 끊겨 남은 조각은 정리
  await db.receipt.deleteMany({ where: { ...target, ready: false, createdAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } } });
  if ((await db.receipt.count({ where: target })) >= MAX_ATTACHMENTS) return { ok: false, error: `첨부는 하나에 ${MAX_ATTACHMENTS}개까지예요` };
  const r = await db.receipt.create({
    data: { ...target, scope, mime: fileMime(name)!, name, size, data: new Uint8Array(0), ready: false, width: 0, height: 0, createdBy: await getMe() },
    select: { id: true },
  });
  return { ok: true, id: r.id };
}

/** 조각 하나 이어 붙이기. offset = 지금까지 보낸 바이트 (같은 조각을 두 번 보내도 한 번만 붙음) */
export async function appendReceiptChunk(form: FormData): Promise<Result> {
  const id = text(form, "id", 40);
  const offset = Number(form.get("offset"));
  const chunk = form.get("chunk");
  if (!(chunk instanceof File) || chunk.size === 0 || chunk.size > CHUNK_MAX || !Number.isInteger(offset)) return { ok: false, error: "파일 조각이 잘못됐어요" };
  const db = await scoped();
  // 우리 커플의, 아직 올리는 중인 첨부인지 먼저 확인 (아래 SQL 은 범위 확인을 못 함)
  if (!(await db.receipt.findUnique({ where: { id, ready: false }, select: { id: true } }))) return { ok: false, error: "파일을 찾지 못했어요" };
  const bytes = new Uint8Array(await chunk.arrayBuffer());
  const n = await prisma.$executeRaw`
    UPDATE "Receipt" SET data = data || ${bytes}::bytea
    WHERE id = ${id} AND ready = false AND octet_length(data) = ${offset}::int AND ${offset + bytes.length}::int <= size`;
  if (n === 1) return { ok: true };
  // 이미 붙은 조각을 다시 보낸 경우는 성공으로
  const row = await prisma.$queryRaw<{ len: number }[]>`SELECT octet_length(data)::int AS len FROM "Receipt" WHERE id = ${id} AND ready = false`;
  if (row[0] && row[0].len >= offset + bytes.length) return { ok: true };
  return { ok: false, error: "파일을 올리다 끊겼어요. 다시 시도해 주세요" };
}

/** 다 받았으면 내용을 확인하고 Blob 으로 옮겨(연결돼 있으면) 보이게 함. 이미지는 브라우저가 만든 미리보기(thumb)도 같이 */
export async function finishReceiptFile(form: FormData): Promise<Result> {
  const db = await scoped();
  const r = await db.receipt.findUnique({
    where: { id: text(form, "id", 40) },
    select: { id: true, scope: true, expenseId: true, eventId: true, taskId: true, noteId: true, name: true, size: true, mime: true, data: true, ready: true },
  });
  if (!r || r.ready || !r.data) return { ok: false, error: "파일을 찾지 못했어요" };
  if (r.data.length !== r.size) return { ok: false, error: "파일을 다 받지 못했어요. 다시 시도해 주세요" };
  const name = r.name ?? "file";
  if (!contentOk(name, r.data)) return { ok: false, error: `${name}: 확장자와 파일 내용이 달라요` };
  const image = isImageMime(r.mime);
  const thumb = form.get("thumb");
  if (image && !(thumb instanceof File && thumb.type === "image/jpeg" && thumb.size <= MAX_THUMB)) return { ok: false, error: "이미지 미리보기를 만들지 못했어요" };
  const small = image ? (thumb as File) : null;
  const px = (k: string) => (image ? Math.min(100_000, Math.max(1, Math.floor(Number(form.get(k))) || 1)) : 0);
  const stored = await storeFileToBlob(`attachments/${r.scope}/${r.eventId ?? r.expenseId ?? r.taskId ?? r.noteId}`, extOf(name), r.data, r.mime, small);
  try {
    const save = db.receipt.update({
      where: { id: r.id, ready: false },
      data: {
        ready: true,
        width: px("w"),
        height: px("h"),
        ...(stored ? { ...stored, data: null } : small ? { thumb: new Uint8Array(await small.arrayBuffer()) } : {}),
      },
    });
    // 결제에 첨부를 붙인 것도 수정으로 남김 (상세의 수정일·수정자)
    if (r.expenseId) await db.$transaction([save, db.expense.update({ where: { id: r.expenseId }, data: { updatedBy: await getMe() } })]);
    else await save;
  } catch (e) {
    // 행을 못 남겼으면 방금 올린 파일도 지움 (주인 없는 파일 방지)
    if (stored) await deleteBlobs([stored]);
    throw e;
  }
  refresh();
  return { ok: true };
}

/** 올리다 실패한 첨부 지우기 (아직 다 안 올라간 것만) */
export async function cancelReceiptFile(id: string): Promise<void> {
  const db = await scoped();
  await db.receipt.deleteMany({ where: { id: String(id), ready: false } });
}

/** 이벤트·할 일·메모 첨부 하나 지우기 (행 + 파일). 결제 첨부는 결제를 저장할 때 같이 지움 (saveExpenseGroup) */
export async function deleteReceipt(id: string): Promise<Result> {
  const db = await scoped();
  const r = await db.receipt.findUnique({ where: { id: String(id), scope: { not: "budget" } }, select: { id: true, url: true, thumbUrl: true } });
  if (!r) return { ok: false, error: "이미 지워진 첨부예요" };
  await db.receipt.deleteMany({ where: { id: r.id } });
  await deleteBlobs([r]);
  refresh();
  return { ok: true };
}

/** 결제 한 건 지우기. 항목에 다른 결제가 남으면 그 결제 화면으로, 마지막이었으면 항목도 지움 */
export async function deleteExpense(id: string, back?: string) {
  const db = await scoped();
  const x = await db.expense.findUnique({ where: { id }, select: { groupId: true } });
  if (!x) redirect(safeBack(back, "/expenses"));
  const blobs = await blobsOfExpenses(db, [id]);
  await db.expense.delete({ where: { id } });
  await deleteBlobs(blobs);
  const left = x.groupId ? await db.expense.findFirst({ where: { groupId: x.groupId }, orderBy: { date: "asc" }, select: { id: true } }) : null;
  if (x.groupId && !left) await db.expenseGroup.deleteMany({ where: { id: x.groupId } });
  refresh();
  redirect(left ? `/expenses/${left.id}` : safeBack(back, "/expenses"));
}

/** 항목 통째로 지우기 (결제·첨부 전부) */
export async function deleteExpenseGroup(groupId: string) {
  const db = await scoped();
  const ids: string[] = (await db.expense.findMany({ where: { groupId }, select: { id: true } })).map((e: { id: string }) => e.id);
  const blobs = await blobsOfExpenses(db, ids);
  await db.$transaction([db.expense.deleteMany({ where: { groupId } }), db.expenseGroup.deleteMany({ where: { id: groupId } })]);
  await deleteBlobs(blobs);
  refresh();
  redirect("/expenses");
}

/* ───────── 메모 ───────── */

/**
 * 메모 저장 (id 가 없으면 새로). 본문은 에디터 JSON 문자열로 받아 스키마로 검사한 뒤 저장.
 * 둘이 같은 메모를 동시에 고치면 나중에 저장한 쪽이 남음
 */
export async function saveNote(input: { id?: string; title?: string; content: string }): Promise<Result<{ id: string }>> {
  const db = await scoped();
  const id = String(input?.id ?? "").slice(0, 40);
  const title = String(input?.title ?? "").trim().slice(0, 80);
  const parsed = parseNoteDoc(input?.content);
  if (!parsed.ok) return parsed;
  if (!title && !parsed.text && !parsed.drawings) return { ok: false, error: "제목이나 내용을 적어 주세요" };
  const me = await getMe();
  const data = { title, content: parsed.doc as Prisma.InputJsonValue, text: parsed.text, drawings: parsed.drawings, updatedBy: me };
  if (!id) {
    const created = await db.note.create({ data: { ...data, createdBy: me }, select: { id: true } });
    refresh();
    return { ok: true, id: created.id };
  }
  const updated = await db.note.updateMany({ where: { id }, data });
  if (!updated.count) return { ok: false, error: "지워진 메모예요" };
  refresh();
  return { ok: true, id };
}

export async function deleteNote(id: string) {
  const db = await scoped();
  const blobs = await db.receipt.findMany({ where: { noteId: id, url: { not: null } }, select: { url: true, thumbUrl: true } });
  await db.note.deleteMany({ where: { id } });
  await deleteBlobs(blobs);
  refresh();
  redirect("/notes");
}

function categoryFields(form: FormData) {
  const color = String(form.get("color") ?? "");
  return { name: text(form, "name", 20), color: COLOR_PALETTE.includes(color) ? color : COLOR_PALETTE[0] };
}

/** 분류를 안 고르고 만든 카테고리의 분류. '신혼집' 분류가 있으면 신혼집 카테고리는 거기로 */
function newCategoryGroup(cats: Awaited<ReturnType<typeof getCategories>>, name: string) {
  const byName = groupOf({ name });
  return groupsOf(cats).includes(byName) ? byName : defaultGroup(cats);
}

export async function addCategory(form: FormData): Promise<Saved> {
  const db = await scoped();
  const { name, color } = categoryFields(form);
  if (!name) return { ok: false, error: "카테고리 이름을 입력해 주세요" };
  const cats = await getCategories();
  if (cats.some((c) => c.name === name)) return { ok: false, error: `'${name}' 카테고리가 이미 있어요` };
  // '기타' 바로 앞에 넣어서 기타는 늘 맨 끝
  const fallback = cats.find((c) => c.name === FALLBACK_CATEGORY);
  const last = Math.max(0, ...cats.filter((c) => c.name !== FALLBACK_CATEGORY).map((c) => c.order));
  const [created] = await db.$transaction([
    db.category.create({ data: { name, color, order: last + 1, budgetGroup: newCategoryGroup(cats, name) } }),
    ...(fallback && fallback.order <= last + 1 ? [db.category.update({ where: { id: fallback.id }, data: { order: last + 2 } })] : []),
  ]);
  refresh();
  return { ok: true, id: created.id, to: safeBack(form.get("back"), "/settings/categories") };
}

/**
 * 예산 설정·작성 화면에서 이름만 적어 바로 카테고리 추가. 색은 아직 안 쓴 색부터 골라 줌.
 * rawGroup 은 예산 분류 (예산 설정에서 보고 있던 분류). 없으면 기본 분류.
 * 화면을 떠나지 않고 슬라이더 목록에 붙여야 해서 이동(redirect) 없이 만든 카테고리를 돌려줌
 */
export async function addBudgetCategory(rawName: string, rawGroup?: string): Promise<{ id: string; name: string; color: string; budget: number }> {
  const db = await scoped();
  const name = String(rawName ?? "").trim().slice(0, 20);
  if (!name) throw new Error("카테고리 이름을 입력해 주세요");
  const cats = await getCategories();
  if (cats.some((c) => c.name === name)) throw new Error(`'${name}' 카테고리가 이미 있어요`);
  const used = new Set(cats.map((c) => c.color));
  const color = COLOR_PALETTE.find((c) => !used.has(c)) ?? COLOR_PALETTE[cats.length % COLOR_PALETTE.length];
  // '기타' 바로 앞에 넣어서 기타는 늘 맨 끝 (addCategory 와 같은 규칙)
  const fallback = cats.find((c) => c.name === FALLBACK_CATEGORY);
  const last = Math.max(0, ...cats.filter((c) => c.name !== FALLBACK_CATEGORY).map((c) => c.order));
  const [created] = await db.$transaction([
    db.category.create({ data: { name, color, order: last + 1, budgetGroup: cleanGroup(rawGroup) ?? newCategoryGroup(cats, name) } }),
    ...(fallback && fallback.order <= last + 1 ? [db.category.update({ where: { id: fallback.id }, data: { order: last + 2 } })] : []),
  ]);
  refresh();
  return { id: created.id, name: created.name, color: created.color, budget: 0 };
}

/** 이름을 바꾸면 그 카테고리의 이벤트도 같이 바꿈. '기타'는 색만 바꿀 수 있음 */
export async function updateCategory(form: FormData): Promise<Saved> {
  const db = await scoped();
  const cat = await db.category.findUnique({ where: { id: text(form, "id", 40) } });
  if (!cat) return { ok: false, error: "지워진 카테고리예요" };
  const { name: input, color } = categoryFields(form);
  const name = cat.name === FALLBACK_CATEGORY ? cat.name : input;
  if (!name) return { ok: false, error: "카테고리 이름을 입력해 주세요" };
  if (name !== cat.name && (await db.category.findFirst({ where: { name } }))) return { ok: false, error: `'${name}' 카테고리가 이미 있어요` };
  await db.$transaction([
    // 분류가 비어 있으면 이름으로 정해지니까, 이름을 바꿔도 분류가 안 바뀌게 지금 분류를 적어 둠
    db.category.update({ where: { id: cat.id }, data: { name, color, budgetGroup: groupOf(cat) } }),
    db.event.updateMany({ where: { category: cat.name }, data: { category: name } }),
    db.expense.updateMany({ where: { category: cat.name }, data: { category: name } }),
    db.expenseGroup.updateMany({ where: { category: cat.name }, data: { category: name } }),
  ]);
  refresh();
  return { ok: true, id: cat.id, to: "/settings/categories" };
}

/**
 * 카테고리 삭제. 그 카테고리의 이벤트(할 일·사진·첨부)와 결제·지출(첨부)도 같이 지움 — 화면에서 확인 창으로 먼저 알림.
 * 지우는 이벤트에 연결된 다른 카테고리의 결제는 남고 연결만 끊김. '기타'는 못 지움
 */
export async function deleteCategory(id: string) {
  const db = await scoped();
  const cat = await db.category.findUnique({ where: { id } });
  if (!cat || cat.name === FALLBACK_CATEGORY) return;
  const where = { category: cat.name };
  const [events, expenses] = await Promise.all([
    db.event.findMany({ where, select: { id: true } }),
    db.expense.findMany({ where: { OR: [where, { group: { is: where } }] }, select: { id: true } }),
  ]);
  const eventIds = events.map((e) => e.id);
  const expenseIds = expenses.map((x) => x.id);
  const blobs = [...(await blobsOfEvents(db, eventIds)), ...(await attachmentBlobsOfEvents(db, eventIds)), ...(await blobsOfExpenses(db, expenseIds))];
  await db.$transaction([
    db.expense.deleteMany({ where: { id: { in: expenseIds } } }),
    db.expenseGroup.deleteMany({ where }),
    db.event.deleteMany({ where: { id: { in: eventIds } } }),
    db.category.delete({ where: { id } }),
  ]);
  await deleteBlobs(blobs);
  refresh();
  redirect("/settings/categories");
}

// ── 예산 ──

/**
 * 예산 분류 이름 바꾸기. 그 분류의 카테고리에 적힌 이름을 모두 바꿈 (금액은 그대로).
 * 예산 설정 화면을 떠나지 않고 바로 저장
 */
export async function renameBudgetGroup(from: string, rawTo: string): Promise<void> {
  const db = await scoped();
  const to = cleanGroup(rawTo);
  if (!to) throw new Error("다른 분류 이름을 입력해 주세요");
  const cats = await getCategories();
  if (to === from) return;
  if (groupsOf(cats).includes(to)) throw new Error(`'${to}' 분류가 이미 있어요`);
  await db.category.updateMany({ where: { id: { in: cats.filter((c) => groupOf(c) === from).map((c) => c.id) } }, data: { budgetGroup: to } });
  refresh();
}

/**
 * 예산 탭의 '+' 로 분류 추가. 분류는 카테고리가 하나는 있어야 남아서(budget-groups.ts) 같은 이름의 카테고리를 같이 만듦 (신혼집 분류의 신혼집처럼).
 * 그 이름의 카테고리가 이미 있으면 새로 만들지 않고 새 분류로 옮김 (예산·기록이 같이 따라감)
 */
export async function addBudgetGroup(rawName: string): Promise<Result<{ group: string }>> {
  const db = await scoped();
  const group = cleanGroup(rawName);
  if (!group || group === FALLBACK_CATEGORY) return { ok: false, error: "다른 분류 이름을 입력해 주세요" };
  const cats = await getCategories();
  if (groupsOf(cats).includes(group)) return { ok: false, error: `'${group}' 분류가 이미 있어요` };
  const same = cats.find((c) => c.name === group);
  if (!same) {
    await addBudgetCategory(group, group);
    return { ok: true, group };
  }
  const old = groupOf(same);
  // 하나뿐인 카테고리를 옮기면 원래 분류가 사라짐
  if (cats.filter((c) => groupOf(c) === old).length === 1)
    return { ok: false, error: `'${old}' 분류에 하나뿐인 카테고리와 이름이 같아요. 예산 설정에서 '${old}' 분류의 이름을 바꿔 주세요` };
  await db.category.update({ where: { id: same.id }, data: { budgetGroup: group } });
  refresh();
  return { ok: true, group };
}

/** 결제·지출 항목을 다른 카테고리로 (상세 화면에서 바로). 계약금·잔금처럼 같은 항목의 결제는 같이 옮김. 옮겼으면 true */
export async function moveExpenseCategory(id: string, category: string): Promise<boolean> {
  const db = await scoped();
  const [x, cats, me] = await Promise.all([
    db.expense.findUnique({ where: { id: String(id) }, select: { id: true, groupId: true } }),
    getCategories(),
    getMe(),
  ]);
  if (!x || !cats.some((c) => c.name === category)) return false;
  const data = { category, updatedBy: me };
  await db.$transaction([
    db.expense.updateMany({ where: x.groupId ? { groupId: x.groupId } : { id: x.id }, data }),
    ...(x.groupId ? [db.expenseGroup.updateMany({ where: { id: x.groupId }, data })] : []),
  ]);
  refresh();
  return true;
}

/**
 * 예산 나누기 저장. 카테고리별 금액(만 원 정수)과 분류를 받아 금액은 원으로 저장. 끝나면 back 분류의 예산 탭으로.
 * 화면에서 막아도 여기서 다시 확인 (총예산 100만 원 이상, 만 원 단위, 모르는 카테고리는 무시)
 */
export async function saveBudgetPlan(plan: { id: string; man: number; group: string }[], back?: string | null) {
  const db = await scoped();
  const cats = await getCategories();
  const byId = new Map((Array.isArray(plan) ? plan : []).map((p) => [String(p?.id), { man: Number(p?.man), group: cleanGroup(p?.group) }]));
  const amounts = cats.map((c) => byId.get(c.id)?.man ?? 0);
  const problem = checkPlan(amounts);
  if (problem) throw new Error(problem);
  await db.$transaction(
    cats.map((c, i) =>
      db.category.update({ where: { id: c.id }, data: { budget: amounts[i] * 10_000, budgetGroup: byId.get(c.id)?.group ?? c.budgetGroup } }),
    ),
  );
  refresh();
  redirect(budgetHref(cleanGroup(back)));
}

// ── 커플 멤버 (카카오 로그인) ──

/** 커플 관리자(만든 사람)만. DB 로 다시 확인 */
async function requireOwner() {
  const me = await currentUser();
  if (!me?.coupleId || me.role !== "OWNER") throw new Error("커플을 만든 사람만 할 수 있어요");
  return me as typeof me & { coupleId: string };
}

/** 멤버 내보내기 (관리자만, 자기 자신은 못 함). 내보낸 사람은 다음 요청부터 바로 못 들어옴 */
export async function removeMember(id: string) {
  const owner = await requireOwner();
  if (typeof id !== "string" || id === owner.id) return;
  await prisma.user.updateMany({ where: { id, coupleId: owner.coupleId }, data: { coupleId: null, role: "MEMBER" } });
  refresh();
}

/** 초대 링크 새로 만들기 (예전 링크는 막힘) */
export async function resetInvite() {
  const owner = await requireOwner();
  await prisma.couple.update({ where: { id: owner.coupleId }, data: { inviteCode: newInviteCode() } });
  refresh();
}

/** 커플 하나에 들어올 수 있는 사람 수 */
const MAX_MEMBERS = 4;

/** 초대 링크로 커플에 합류. 이미 다른 커플에 있으면 안 됨, 커플당 4명까지. 안 되면 초대 화면에 이유를 보여 줌 */
export async function joinCouple(code: string) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const c = String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const fail = (why: string) => redirect(`/join/${c}?error=${why}`);
  if (me.coupleId) fail("already");
  const couple = await prisma.couple.findUnique({ where: { inviteCode: c }, include: { _count: { select: { users: true } } } });
  if (!couple || couple.id === LEGACY_COUPLE) fail("invalid");
  if (couple!._count.users >= MAX_MEMBERS) fail("full");
  const { count } = await prisma.user.updateMany({ where: { id: me.id, coupleId: null }, data: { coupleId: couple!.id, role: "MEMBER" } });
  if (!count) fail("already");
  refresh();
  redirect("/");
}

/**
 * 커플 나가기 / 계정 삭제.
 * - 나가기: 내 계정은 남고 커플에서만 빠짐 (혼자 남은 마지막 사람이면 커플 데이터도 지움)
 * - 계정 삭제: 위 + 내 계정(카카오 연결 정보·이름) 삭제, 로그아웃
 * 커플에 아무도 안 남으면 일정·결제·메모·사진·첨부를 모두 지움 (파일 저장소 포함)
 */
export async function leaveCouple(form: FormData) {
  const me = await currentUser();
  if (!me) redirect("/login");
  const deleteAccount = form.get("deleteAccount") === "on";
  if (text(form, "confirm", 20) !== (deleteAccount ? "계정 삭제" : "나가기")) redirect(`/settings/leave?error=confirm${deleteAccount ? "&delete=1" : ""}`);
  const coupleId = me.coupleId;
  if (coupleId) {
    await prisma.user.update({ where: { id: me.id }, data: { coupleId: null, role: "MEMBER" } });
    const left = await prisma.user.findMany({ where: { coupleId }, orderBy: { createdAt: "asc" }, select: { id: true, role: true } });
    if (left.length === 0) await deleteCoupleData(coupleId);
    // 만든 사람이 나가면 남은 사람 중 먼저 들어온 사람이 이어받음
    else if (me.role === "OWNER" && !left.some((u) => u.role === "OWNER")) await prisma.user.update({ where: { id: left[0].id }, data: { role: "OWNER" } });
  }
  if (deleteAccount) {
    await prisma.user.delete({ where: { id: me.id } });
    (await cookies()).delete(SESSION_COOKIE);
    redirect("/login");
  }
  refresh();
  redirect("/start");
}

/** 커플 데이터 전부 지우기: 파일 저장소(사진·첨부) → 행 (커플을 지우면 일정·할 일·결제·메모가 같이 지워짐) */
async function deleteCoupleData(coupleId: string) {
  const db = scopedClient(coupleId);
  const [photos, receipts] = await Promise.all([
    db.photo.findMany({ where: { url: { not: null } }, select: { url: true, thumbUrl: true } }),
    db.receipt.findMany({ where: { url: { not: null } }, select: { url: true, thumbUrl: true } }),
  ]);
  await deleteBlobs([...photos, ...receipts]);
  await prisma.couple.delete({ where: { id: coupleId } });
}

/** 이름 바꾸기 (본인, 또는 관리자가 우리 커플 멤버). 체크한 사람으로 남는 이름 */
export async function renameUser(form: FormData) {
  const me = await currentUser();
  const id = text(form, "id", 40);
  const name = text(form, "name", 30);
  if (!me || !name) return;
  if (id !== me.id) {
    const owner = await requireOwner();
    await prisma.user.updateMany({ where: { id, coupleId: owner.coupleId }, data: { name } });
  } else {
    await prisma.user.update({ where: { id }, data: { name } });
  }
  refresh();
  redirect("/settings");
}

// ── 후원 안내 (개발자에게 커피 한 잔) ──

/** 팝업 버튼: 나중에(30일) · 다시 보지 않기 · 커피 보냄(180일) */
export async function answerSupport(kind: "later" | "never" | "supported") {
  const me = await currentUser();
  if (!me || !["later", "never", "supported"].includes(kind)) return;
  await prisma.user.update({ where: { id: me.id }, data: supportAnswer(kind) });
  refresh();
}
