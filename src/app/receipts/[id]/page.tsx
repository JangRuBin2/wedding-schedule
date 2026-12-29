import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { scoped } from "@/lib/tenant";
import { isImageMime, sizeLabel } from "@/lib/attach";
import { dateTimeLabel } from "@/lib/dates";
import { noteTitle } from "@/lib/note-doc";

export const dynamic = "force-dynamic";

/** 첨부 이미지 크게 보기. 삭제는 붙인 곳의 수정 화면에서 */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const db = await scoped();
  const { id } = await params;
  const r = await db.receipt.findUnique({
    where: { id },
    select: { id: true, width: true, height: true, mime: true, name: true, size: true, ready: true, createdAt: true, createdBy: true, expense: { select: { id: true, title: true } }, event: { select: { id: true, title: true } }, task: { select: { id: true, content: true } }, note: { select: { id: true, title: true, text: true, drawings: true } } },
  });
  if (!r || !r.ready) notFound();
  // 파일 첨부는 이 화면 대신 파일 자체로 (PDF 는 열고, 나머지는 내려받기)
  if (!isImageMime(r.mime)) redirect(`/api/receipts/${r.id}`);
  const parent = r.event
    ? { href: `/events/${r.event.id}`, title: r.event.title }
    : r.task
      ? { href: `/tasks/${r.task.id}/edit`, title: r.task.content }
      : r.note
        ? { href: `/notes/${r.note.id}`, title: noteTitle(r.note) }
        : { href: `/expenses/${r.expense?.id}`, title: r.expense?.title };
  return (
    <main className="space-y-4">
      <Link href={parent.href} className="block pt-2 text-[13px] font-semibold text-sub">‹ {parent.title}</Link>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/receipts/${r.id}`} alt={r.name ?? `${parent.title} 증빙`} width={r.width} height={r.height} className="h-auto w-full rounded-[18px] bg-card" />
      <p className="px-1 text-[12px] break-words text-sub">
        {r.name && `${r.name} · `}
        {r.size != null && `${sizeLabel(r.size)} · `}
        {dateTimeLabel(r.createdAt)} 첨부{r.createdBy && ` · ${r.createdBy}`} ·{" "}
        <a href={`/api/receipts/${r.id}`} target="_blank" rel="noreferrer" className="underline underline-offset-2">{r.name ? "원본 열기" : "크게 열기"}</a>
        {" · "}
        <a href={`/api/receipts/${r.id}?download=1`} className="underline underline-offset-2">저장</a>
      </p>
    </main>
  );
}
