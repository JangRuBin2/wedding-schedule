import { appendReceiptChunk, cancelReceiptFile, finishReceiptFile, startReceiptFile } from "@/app/actions";
import { CHUNK, fileMime, isImageMime, type AttachScope } from "./attach";
import { preview } from "./shrink";

/**
 * 첨부 하나를 2MB 씩 나눠 올림 (Vercel 요청 한도 4.5MB 때문에 한 번에 못 보냄). 이미지는 미리보기도 같이.
 * 중간에 실패하면 올리다 만 것을 지우고 에러를 던짐
 */
export async function uploadAttachment(scope: AttachScope, targetId: string, file: File, onProgress: (pct: number) => void) {
  // 열 수 없는 이미지는 올리기 전에 여기서 걸림
  const image = isImageMime(fileMime(file.name) ?? "") ? await preview(file) : null;
  const start = await startReceiptFile(scope, targetId, { name: file.name, size: file.size, type: file.type });
  if (!start.ok) throw new Error(start.error);
  try {
    for (let offset = 0; offset < file.size; offset += CHUNK) {
      const part = new FormData();
      part.set("id", start.id);
      part.set("offset", String(offset));
      part.set("chunk", file.slice(offset, offset + CHUNK), "chunk");
      // 조각 하나는 한 번 더 시도 (같은 조각을 두 번 보내도 서버가 한 번만 붙임)
      let r = await appendReceiptChunk(part).catch(() => null);
      if (!r?.ok) r = await appendReceiptChunk(part);
      if (!r.ok) throw new Error(r.error);
      onProgress(Math.min(100, Math.round(((offset + CHUNK) / file.size) * 100)));
    }
    const end = new FormData();
    end.set("id", start.id);
    if (image) {
      end.set("thumb", image.thumb, "thumb.jpg");
      end.set("w", String(image.w));
      end.set("h", String(image.h));
    }
    const done = await finishReceiptFile(end);
    if (!done.ok) throw new Error(done.error);
  } catch (e) {
    await cancelReceiptFile(start.id).catch(() => {});
    throw e;
  }
}
