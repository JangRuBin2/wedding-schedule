import { fitScale, thumbCrop } from "./image-size";

async function open(file: File) {
  return createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error(`'${file.name}' 은(는) 열 수 없는 이미지예요. JPG·PNG 로 올려 주세요`);
  });
}

function draw(bmp: ImageBitmap, from: { x: number; y: number; w: number; h: number }, scale: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(from.w * scale));
  canvas.height = Math.max(1, Math.round(from.h * scale));
  const ctx = canvas.getContext("2d")!;
  // 투명 PNG(캡처 등)가 검게 나오지 않게 흰 바탕
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, from.x, from.y, from.w, from.h, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function jpeg(canvas: HTMLCanvasElement, quality: number) {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
  if (!blob) throw new Error("이미지를 처리하지 못했어요");
  return blob;
}

/**
 * 브라우저에서 이미지를 긴 쪽 max px 쯤의 JPEG 로 줄임 (휴대폰 사진 회전 정보도 반영). 사진·증빙 업로드 공통.
 * 세로로 긴 캡처는 글씨가 읽히게 짧은 쪽을 남기고(fitScale), maxBytes 를 넘으면 화질 → 크기 순으로 낮춤
 */
export async function shrink(file: File, max: number, quality: number, maxBytes: number) {
  const bmp = await open(file);
  try {
    let scale = fitScale(bmp.width, bmp.height, max);
    for (let i = 0; ; i++) {
      const canvas = draw(bmp, { x: 0, y: 0, w: bmp.width, h: bmp.height }, scale);
      for (const q of [quality, 0.7, 0.55]) {
        const blob = await jpeg(canvas, q);
        if (blob.size <= maxBytes || (i === 5 && q === 0.55)) return { blob, w: canvas.width, h: canvas.height };
      }
      scale *= 0.8;
    }
  } finally {
    bmp.close();
  }
}

/** 목록에 네모로 보이는 미리보기. 짧은 쪽을 400px 로 맞추고 아주 긴 이미지는 가운데만 */
export const thumbnail = async (file: File) => (await preview(file)).thumb;

/** 미리보기 + 원본 크기 (원본 그대로 올리는 첨부용) */
export async function preview(file: File) {
  const bmp = await open(file);
  try {
    const { scale, ...from } = thumbCrop(bmp.width, bmp.height);
    return { thumb: await jpeg(draw(bmp, from, scale), 0.75), w: bmp.width, h: bmp.height };
  } finally {
    bmp.close();
  }
}
