import type { ReactNode } from "react";
import Link from "next/link";
import { extLabel, isImageMime, sizeLabel } from "@/lib/attach";
import { dateLabel } from "@/lib/dates";
import type { ReceiptInfo } from "@/lib/meta";

/** 첨부 한 줄 모양: 왼쪽 칸(미리보기·확장자) + 이름 + 아래 설명, 오른쪽에 버튼. 상세·작성 화면 공통 */
export function AttachmentLine({ thumb, label, name, meta, children }: { thumb?: string; label: string; name: ReactNode; meta: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 py-2">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-save-soft text-[11px] font-bold text-save">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {thumb ? <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" /> : label}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px]">{name}</span>
        <span className="num block text-[12px] text-sub">{meta}</span>
      </span>
      {children}
    </li>
  );
}

/** 저장된 첨부 한 줄. 이미지는 크게 보기 화면, PDF 는 새 탭, 나머지는 내려받기. children = 오른쪽 버튼 (없으면 '저장' = 내려받기) */
export function AttachmentRow({ file, alt, children }: { file: ReceiptInfo; alt: string; children?: ReactNode }) {
  const image = isImageMime(file.mime);
  const name = file.name ?? alt;
  const src = `/api/receipts/${file.id}`;
  return (
    <AttachmentLine
      thumb={image ? `${src}?size=thumb` : undefined}
      label={extLabel(file)}
      name={
        image ? (
          <Link href={`/receipts/${file.id}`} title={name}>{name}</Link>
        ) : (
          <a href={src} target="_blank" rel="noreferrer" title={name}>{name}</a>
        )
      }
      meta={[extLabel(file), file.size != null && sizeLabel(file.size), dateLabel(file.createdAt)].filter(Boolean).join(" · ")}
    >
      {children ?? (
        <a href={`${src}?download=1`} aria-label={`${name} 내려받기`} className="shrink-0 px-1 py-2 text-[12px] font-semibold text-save">
          저장
        </a>
      )}
    </AttachmentLine>
  );
}
