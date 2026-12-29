"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ACCEPT, ATTACH_HINT, extOf, fileMime, isImageMime, MAX_ATTACHMENTS, pickFiles, sizeLabel } from "@/lib/attach";
import { AttachmentLine } from "./AttachmentRow";

const isImage = (f: File) => isImageMime(fileMime(f.name) ?? "");

/**
 * 저장할 때 같이 올릴 첨부 고르기 (작성 화면). 고른 파일은 위 폼이 들고 있다가 저장한 뒤 올림.
 * kept = 이미 저장된 첨부 줄(수정 화면), keptCount 는 그 수. label 은 어디 첨부인지 (화면 읽기용)
 */
export function FilePicker({
  label,
  files,
  disabled,
  onFiles,
  onError,
  kept,
  keptCount = 0,
}: {
  label: string;
  files: File[];
  disabled: boolean;
  onFiles: (fs: File[]) => void;
  onError: (msg: string) => void;
  kept?: ReactNode;
  keptCount?: number;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const next = files.map((f) => (isImage(f) ? URL.createObjectURL(f) : ""));
    setUrls(next);
    return () => next.forEach((u) => u && URL.revokeObjectURL(u));
  }, [files]);
  const room = MAX_ATTACHMENTS - keptCount - files.length;

  return (
    <div className="space-y-1.5">
      <h3 className="text-[12px] font-semibold text-sub">첨부파일</h3>
      {keptCount + files.length > 0 && (
        <ul className="ledger">
          {kept}
          {files.map((f, i) => (
            <AttachmentLine key={`${f.name}-${f.size}-${i}`} thumb={urls[i] || undefined} label={extOf(f.name).toUpperCase()} name={f.name} meta={`${extOf(f.name).toUpperCase()} · ${sizeLabel(f.size)} · 새로`}>
              <RemoveButton name={f.name} disabled={disabled} onClick={() => onFiles(files.filter((_, j) => j !== i))} />
            </AttachmentLine>
          ))}
        </ul>
      )}
      {room > 0 && (
        <button
          type="button"
          onClick={() => picker.current?.click()}
          disabled={disabled}
          aria-label={`${label} 첨부 더하기`}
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
        aria-label={`${label} 첨부 고르기`}
        onChange={(e) => {
          const { fit, problems } = pickFiles([...(e.target.files ?? [])], room);
          e.target.value = "";
          onError(problems.join("\n"));
          onFiles([...files, ...fit]);
        }}
      />
      <p className="text-[11px] text-faint">{ATTACH_HINT}</p>
    </div>
  );
}

export function RemoveButton({ name, disabled, onClick }: { name: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={`${name} 빼기`} className="shrink-0 px-2 py-2 text-[14px] text-faint">
      ✕
    </button>
  );
}
