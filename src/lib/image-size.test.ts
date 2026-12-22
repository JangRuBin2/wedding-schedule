import assert from "node:assert/strict";
import { test } from "node:test";
import { fitScale, thumbCrop } from "./image-size";

test("보통 사진은 긴 쪽 기준, 작은 이미지는 그대로", () => {
  assert.equal(Math.round(4000 * fitScale(4000, 3000, 2000)), 2000);
  assert.equal(fitScale(800, 600, 2000), 1);
});

test("세로로 긴 캡처는 글씨가 읽히게 가로를 남긴다", () => {
  assert.equal(fitScale(1080, 8000, 2000), 1);
  const s = fitScale(1440, 20_000, 2000);
  assert.ok(20_000 * s <= 10_000 && 1440 * s * 20_000 * s <= 12_000_001);
  assert.ok(1440 * s > 700);
});

test("미리보기는 짧은 쪽 400, 아주 길면 가운데만", () => {
  assert.deepEqual(thumbCrop(1000, 8000), { x: 0, y: 3000, w: 1000, h: 2000, scale: 0.4 });
  assert.deepEqual(thumbCrop(4000, 3000), { x: 0, y: 0, w: 4000, h: 3000, scale: 400 / 3000 });
});
