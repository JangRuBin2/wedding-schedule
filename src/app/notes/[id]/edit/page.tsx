import { notFound } from "next/navigation";
import type { JSONContent } from "@tiptap/core";
import { scoped } from "@/lib/tenant";
import { Attachments } from "@/components/Attachments";
import { NoteEditor } from "@/components/notes/NoteEditor";
import { SubmitButton } from "@/components/SubmitButton";
import { WriteHeader } from "@/components/WriteHeader";
import { deleteNote } from "../../../actions";

export const dynamic = "force-dynamic";

/** 메모 고치기 (작성 화면) */
export default async function EditNotePage({ params }: { params: Promise<{ id: string }> }) {
  const db = await scoped();
  const { id } = await params;
  const n = await db.note.findUnique({ where: { id }, select: { id: true, title: true, content: true, receipts: { where: { ready: true }, orderBy: { createdAt: "asc" }, select: { id: true, width: true, height: true, mime: true, name: true, size: true, createdAt: true } } } });
  if (!n) notFound();
  return (
    <main className="space-y-5">
      <WriteHeader back={`/notes/${n.id}`} backLabel="취소" title="메모 수정" />
      <NoteEditor id={n.id} title={n.title} content={n.content as JSONContent} />
      <section id="files">
        <h2 className="section-title">첨부파일</h2>
        <Attachments scope="note" targetId={n.id} files={n.receipts} />
      </section>
      <form action={deleteNote.bind(null, n.id)} className="text-center">
        <SubmitButton base="btn-ghost" className="!text-spend" pendingText="삭제 중…" confirm={n.receipts.length ? `메모를 지울까요? 첨부 ${n.receipts.length}개도 같이 지워져요` : undefined}>
          이 메모 삭제
        </SubmitButton>
      </form>
    </main>
  );
}
