"use client";
import { useEffect, useState } from "react";

export const MAX_PHOTOS = 6;

/** 올릴 사진 고르기 + 미리보기 (한 번에 6장). 올리는 건 위 화면에서 (lib/upload-photos) */
export function PhotoPicker({ files, onFiles, onError, disabled = false }: { files: File[]; onFiles: (fs: File[]) => void; onError: (msg: string) => void; disabled?: boolean }) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const next = files.map((f) => URL.createObjectURL(f));
    setUrls(next);
    return () => next.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  return (
    <>
      <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line bg-paper py-8 text-center">
        <span className="text-[24px] text-sub" aria-hidden>＋</span>
        <span className="text-[14px] font-semibold">사진 선택</span>
        <span className="text-[12px] text-sub">최대 {MAX_PHOTOS}장</span>
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={disabled}
          className="sr-only"
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])].filter((f) => f.type.startsWith("image/"));
            onError(picked.length > MAX_PHOTOS ? `한 번에 최대 ${MAX_PHOTOS}장까지 올릴 수 있어요. 앞의 ${MAX_PHOTOS}장만 선택했어요` : "");
            onFiles(picked.slice(0, MAX_PHOTOS));
          }}
        />
      </label>
      {urls.length > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {urls.map((u, i) => (
            <li key={u} className="relative aspect-square overflow-hidden rounded-xl bg-paper">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt={`고른 사진 ${i + 1}`} className="h-full w-full object-cover" />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
