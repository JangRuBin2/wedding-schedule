import { addPhotos } from "@/app/actions";
import { shrink, thumbnail } from "./shrink";

/** 이벤트 사진 올리기 (최대 6장): 브라우저에서 줄여서 한 번에 보냄 */
export async function uploadPhotos(eventId: string, files: File[]) {
  const fd = new FormData();
  fd.set("eventId", eventId);
  // 한 번에 다 보내니까 합쳐서 요청 한도 4MB 안에 들게
  const maxBytes = Math.min(1_400_000, Math.floor(3_600_000 / files.length) - 100_000);
  for (const f of files) {
    const full = await shrink(f, 1600, 0.82, maxBytes);
    const thumb = await thumbnail(f);
    fd.append("photo", full.blob, "photo.jpg");
    fd.append("thumb", thumb, "thumb.jpg");
    fd.append("w", String(full.w));
    fd.append("h", String(full.h));
  }
  await addPhotos(fd);
}
