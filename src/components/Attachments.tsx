"use client";
import { useRef, useState } from "react";
import { deleteReceipt } from "@/app/actions";
import { ACCEPT, ATTACH_HINT, extOf, MAX_ATTACHMENTS, pickFiles, sizeLabel, type AttachScope } from "@/lib/attach";
import type { ReceiptInfo } from "@/lib/meta";
import { uploadAttachment } from "@/lib/upload-file";
import { AttachmentLine, AttachmentRow } from "./AttachmentRow";

/** 이벤트·할 일·메모 첨부파일 (수정 화면). 고르면 바로 올라가고, 삭제는 한 번 묻고 바로 지움 (위 내용 저장과 따로) */
export function Attachments({ scope, targetId, files }: { scope: Exclude<AttachScope, "budget">; targetId: string; files: ReceiptInfo[] }) {
  const picker = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<{ file: File; pct: number }[]>([]);
  const [deleting, setDeleting] = useState("");
  const [error, setError] = useState("");
  const busy = uploading.length > 0 || !!deleting;
  const room = MAX_ATTACHMENTS - files.length;

  const upload = async (picked: File[]) => {
    const { fit, problems } = pickFiles(picked, room);
    setError(problems.join("\n"));
    setUploading(fit.map((file) => ({ file, pct: 0 })));
    for (const file of fit) {
      try {
        await uploadAttachment(scope, targetId, file, (pct) => setUploading((u) => u.map((x) => (x.file === file ? { ...x, pct } : x))));
      } catch (e) {
        const why = e instanceof Error && e.message ? e.message : "올리지 못했어요. 다시 시도해 주세요";
        problems.push(why.includes(file.name) ? why : `${file.name}: ${why}`);
        setError(problems.join("\n"));
      }
      setUploading((u) => u.filter((x) => x.file !== file));
    }
  };

  const remove = async (f: ReceiptInfo) => {
    if (!window.confirm(`'${f.name ?? "이미지"}' 첨부를 삭제할까요? 되돌릴 수 없어요`)) return;
    setError("");
    setDeleting(f.id);
    const r = await deleteReceipt(f.id).catch(() => null);
    if (!r?.ok) setError(r?.error ?? "삭제하지 못했어요. 다시 시도해 주세요");
    setDeleting("");
  };

  return (
    <div className="card space-y-2">
      {files.length + uploading.length > 0 && (
        <ul className="ledger">
          {files.map((f) => (
            <AttachmentRow key={f.id} file={f} alt="이미지">
              <button
                type="button"
                onClick={() => remove(f)}
                disabled={busy}
                aria-label={`${f.name ?? "이미지"} 삭제`}
                className="shrink-0 px-1 py-2 text-[12px] font-semibold text-spend disabled:opacity-50"
              >
                {deleting === f.id ? "삭제 중…" : "삭제"}
              </button>
            </AttachmentRow>
          ))}
          {uploading.map(({ file, pct }, i) => (
            <AttachmentLine key={`${file.name}-${i}`} label={extOf(file.name).toUpperCase()} name={file.name} meta={`${sizeLabel(file.size)} · 올리는 중 ${pct}%`}>
              <progress value={pct} max={100} aria-label={`${file.name} 올리는 중`} className="h-1.5 w-16 shrink-0 accent-save" />
            </AttachmentLine>
          ))}
        </ul>
      )}
      {room > 0 && (
        <button
          type="button"
          onClick={() => picker.current?.click()}
          disabled={busy}
          aria-busy={busy}
          className="w-full rounded-xl border border-dashed border-line py-2.5 text-[13px] font-semibold text-sub disabled:opacity-50"
        >
          + 파일 첨부
        </button>
      )}
      <input
        ref={picker}
        type="file"
        accept={ACCEPT}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="첨부파일 고르기"
        onChange={(e) => {
          const picked = [...(e.target.files ?? [])];
          e.target.value = "";
          if (picked.length) upload(picked);
        }}
      />
      <p className="text-[11px] text-faint">{ATTACH_HINT}</p>
      {error && <p role="alert" className="text-[13px] font-semibold whitespace-pre-line text-spend">{error}</p>}
    </div>
  );
}
