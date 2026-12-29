"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { AttachScope } from "@/lib/attach";
import { uploadAttachment } from "@/lib/upload-file";
import { uploadPhotos } from "@/lib/upload-photos";
import { FilePicker } from "./FilePicker";
import { PhotoPicker } from "./PhotoPicker";

type Saved = { ok: true; id: string; to: string } | { ok: false; error: string };

/**
 * 저장 폼 (작성 화면). 저장에 실패하면 적은 내용을 그대로 둔 채 이유를 보여 줌.
 * attach 가 있으면 첨부를, photos 면 사진도 같이 골라서 저장한 뒤 올림.
 * 저장은 됐는데 올리다 실패하면 적은 칸은 잠그고 남은 파일만 다시 올림 (중복으로 안 생기게). footer 는 저장 버튼 아래
 */
export function SaveForm({
  action,
  attach,
  photos = false,
  children,
  footer,
}: {
  action: (form: FormData) => Promise<Saved>;
  attach?: { scope: AttachScope; label: string };
  photos?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [images, setImages] = useState<File[]>([]);
  const [saved, setSaved] = useState<{ id: string; to: string } | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const busy = !!status;

  const submit = async (form: FormData) => {
    setError("");
    setStatus("저장 중…");
    let done = saved;
    try {
      if (!done) {
        const r = await action(form);
        if (!r.ok) throw new Error(r.error);
        done = { id: r.id, to: r.to };
        if (files.length || images.length) setSaved(done);
      }
      if (images.length) {
        setStatus("사진 올리는 중…");
        await uploadPhotos(done.id, images);
        setImages([]);
      }
      if (attach) {
        for (const [i, f] of files.entries()) {
          const label = `첨부 올리는 중 ${i + 1}/${files.length}`;
          setStatus(label);
          await uploadAttachment(attach.scope, done.id, f, (pct) => setStatus(`${label} · ${pct}%`));
          setFiles((prev) => prev.filter((x) => x !== f));
        }
      }
      router.push(done.to);
    } catch (e) {
      const why = e instanceof Error && e.message ? e.message : "저장하지 못했어요. 다시 시도해 주세요";
      setStatus("");
      setError(done ? `내용은 저장했지만 파일을 다 올리지 못했어요\n${why}` : why);
    }
  };

  return (
    <form
      className="card space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) submit(new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter));
      }}
    >
      <fieldset disabled={!!saved} className={`min-w-0 space-y-5 ${saved ? "opacity-60" : ""}`}>
        {children}
      </fieldset>
      {photos && (
        <div className="space-y-1.5">
          <h3 className="text-[12px] font-semibold text-sub">사진</h3>
          <PhotoPicker files={images} onFiles={setImages} onError={setError} disabled={busy} />
        </div>
      )}
      {attach && <FilePicker label={attach.label} files={files} disabled={busy} onFiles={setFiles} onError={setError} />}
      {error && <p role="alert" className="text-[13px] font-semibold whitespace-pre-line text-spend">{error}</p>}
      <button type="submit" disabled={busy} aria-busy={busy} className="btn w-full disabled:opacity-60">
        {status || (saved ? (files.length + images.length ? `남은 파일 ${files.length + images.length}개 다시 올리기` : "완료") : "저장")}
      </button>
      {saved && !busy && files.length + images.length > 0 && (
        <button type="button" onClick={() => router.push(saved.to)} className="block w-full text-center text-[13px] font-semibold text-sub">
          남은 파일 없이 마치기
        </button>
      )}
      {!saved && footer}
    </form>
  );
}
