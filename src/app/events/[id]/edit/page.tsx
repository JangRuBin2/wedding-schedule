import { notFound } from "next/navigation";
import { scoped } from "@/lib/tenant";
import { getCategories } from "@/lib/categories";
import { ymd } from "@/lib/dates";
import { Attachments } from "@/components/Attachments";
import { EventFields } from "@/components/EventFields";
import { PhotoGrid } from "@/components/PhotoGrid";
import { PhotoUploader } from "@/components/PhotoUploader";
import { SubmitButton } from "@/components/SubmitButton";
import { WriteHeader } from "@/components/WriteHeader";
import { deleteEvent, updateEvent } from "../../../actions";

export const dynamic = "force-dynamic";

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const db = await scoped();
  const { id } = await params;
  const [e, cats] = await Promise.all([
    db.event.findUnique({
      where: { id },
      include: {
        _count: { select: { tasks: true, expenses: true, photos: true } },
        photos: { orderBy: { createdAt: "asc" }, select: { id: true } },
        receipts: { where: { ready: true }, orderBy: { createdAt: "asc" }, select: { id: true, width: true, height: true, mime: true, name: true, size: true, createdAt: true } },
      },
    }),
    getCategories(),
  ]);
  if (!e) notFound();
  return (
    <main className="space-y-6">
      <WriteHeader back={`/events/${e.id}`} backLabel="취소" title="이벤트 수정" />
      <form action={updateEvent} className="card space-y-5">
        <input type="hidden" name="id" value={e.id} />
        <EventFields categories={cats} v={{ ...e, date: e.date ? ymd(e.date) : "", undated: !e.date }} />
        <SubmitButton pendingText="저장 중…" className="w-full">저장</SubmitButton>
      </form>
      <section id="photos">
        <h2 className="section-title">사진</h2>
        <div className="card space-y-4">
          {e.photos.length > 0 && <PhotoGrid photos={e.photos} />}
          <PhotoUploader eventId={e.id} stay />
        </div>
      </section>
      <section id="files">
        <h2 className="section-title">첨부파일</h2>
        <Attachments scope="event" targetId={e.id} files={e.receipts} />
      </section>
      <form action={deleteEvent.bind(null, e.id)} className="text-center">
        <SubmitButton base="btn-ghost" className="!text-spend" pendingText="삭제 중…">이 이벤트 삭제</SubmitButton>
        {(e._count.tasks > 0 || e._count.photos > 0 || e.receipts.length > 0 || e._count.expenses > 0) && (
          <p className="mt-1.5 text-[12px] text-sub">
            {[e._count.tasks > 0 && `할 일 ${e._count.tasks}개`, e._count.photos > 0 && `사진 ${e._count.photos}장`, e.receipts.length > 0 && `첨부 ${e.receipts.length}개`].filter(Boolean).join(", ")}{(e._count.tasks > 0 || e._count.photos > 0 || e.receipts.length > 0) && "도 함께 삭제돼요. "}{e._count.expenses > 0 && `결제·지출 ${e._count.expenses}건은 남고 이벤트 연결만 끊겨요`}
          </p>
        )}
      </form>
    </main>
  );
}
