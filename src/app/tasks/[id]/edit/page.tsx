import { notFound } from "next/navigation";
import { scoped } from "@/lib/tenant";
import { safeBack } from "@/lib/back";
import { ymd } from "@/lib/dates";
import { Attachments } from "@/components/Attachments";
import { EventSelect } from "@/components/EventSelect";
import { SubmitButton } from "@/components/SubmitButton";
import { WriteHeader } from "@/components/WriteHeader";
import { deleteTask, updateTask } from "../../../actions";

export const dynamic = "force-dynamic";

export default async function EditTaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ back?: string | string[] }> }) {
  const db = await scoped();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [t, events] = await Promise.all([
    db.task.findUnique({ where: { id }, include: { event: { select: { id: true, title: true } }, receipts: { where: { ready: true }, orderBy: { createdAt: "asc" }, select: { id: true, width: true, height: true, mime: true, name: true, size: true, createdAt: true } } } }),
    db.event.findMany({ orderBy: [{ order: "asc" }], select: { id: true, title: true, category: true, date: true, done: true } }),
  ]);
  if (!t) notFound();
  const back = safeBack(sp.back, `/events/${t.event.id}`);
  return (
    <main className="space-y-6">
      <WriteHeader back={back} backLabel="취소" title="할 일 수정" sub={t.event.title} />
      <form action={updateTask} className="card space-y-5">
        <input type="hidden" name="id" value={t.id} />
        <input type="hidden" name="back" value={back} />
        <EventSelect events={events} value={t.event.id} />
        <label className="block space-y-1">
          <span className="label">할 일</span>
          <input name="content" defaultValue={t.content} required maxLength={200} className="input" />
        </label>
        <label className="block space-y-1">
          <span className="label">날짜 (선택)</span>
          <input name="date" type="date" defaultValue={t.date ? ymd(t.date) : ""} className="input" />
        </label>
        <SubmitButton pendingText="저장 중…" className="w-full">저장</SubmitButton>
      </form>
      <section id="files">
        <h2 className="section-title">첨부파일</h2>
        <Attachments scope="task" targetId={t.id} files={t.receipts} />
      </section>
      <form action={deleteTask.bind(null, t.id, back)} className="text-center">
        <SubmitButton base="btn-ghost" className="!text-spend" pendingText="삭제 중…" confirm={t.receipts.length ? `할 일을 지울까요? 첨부 ${t.receipts.length}개도 같이 지워져요` : undefined}>이 할 일 삭제</SubmitButton>
      </form>
    </main>
  );
}
