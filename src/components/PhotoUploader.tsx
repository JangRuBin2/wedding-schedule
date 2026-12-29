"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { uploadPhotos } from "@/lib/upload-photos";
import { PhotoPicker } from "./PhotoPicker";

/** 사진 올리기 (작성 화면). 고르면 미리보기, 저장을 누르면 줄여서 올리고 이벤트 화면으로. stay 면 이동하지 않음 (이벤트 수정 화면 안) */
export function PhotoUploader({ eventId, stay = false }: { eventId: string; stay?: boolean }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const submit = async () => {
    setError("");
    setPending(true);
    try {
      await uploadPhotos(eventId, files);
      setFiles([]);
      if (!stay) return router.push(`/events/${eventId}`);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "업로드에 실패했어요. 다시 시도해 주세요");
    }
    setPending(false);
  };

  return (
    <div className="space-y-4">
      <PhotoPicker files={files} onFiles={setFiles} onError={setError} disabled={pending} />
      {error && <p role="alert" className="text-[13px] font-semibold text-spend">{error}</p>}
      {(!stay || files.length > 0) && (
        <button type="button" onClick={submit} disabled={!files.length || pending} className="btn w-full disabled:opacity-50" aria-busy={pending}>
          {pending ? "업로드 중…" : files.length ? `사진 ${files.length}장 저장` : "저장"}
        </button>
      )}
    </div>
  );
}
