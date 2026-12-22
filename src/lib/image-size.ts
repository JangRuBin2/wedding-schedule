/** 올리는 이미지를 얼마나 줄일지 (계산만, 실제로 줄이는 건 shrink.ts) */
const MIN_SHORT = 1200; // 긴 캡처도 짧은 쪽은 이만큼 남김
const MAX_SIDE = 10_000;
const MAX_AREA = 12_000_000; // 아이폰 캔버스 한도(약 1,670만 화소) 안

/** 긴 쪽을 max 로. 단 그러면 짧은 쪽이 MIN_SHORT 보다 작아지는 긴 이미지는 짧은 쪽 기준으로. 원본보다 키우지 않음 */
export const fitScale = (w: number, h: number, max: number) =>
  Math.min(1, Math.max(max / Math.max(w, h), MIN_SHORT / Math.min(w, h)), MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_AREA / (w * h)));

/** 미리보기: 짧은 쪽을 size 로, 비율이 2:1 을 넘으면 가운데만 잘라 씀 */
export function thumbCrop(w: number, h: number, size = 400) {
  const short = Math.min(w, h);
  const cw = Math.min(w, short * 2);
  const ch = Math.min(h, short * 2);
  return { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch, scale: Math.min(1, size / short) };
}
