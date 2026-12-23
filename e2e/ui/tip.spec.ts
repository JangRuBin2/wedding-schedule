import { expect, test } from "@playwright/test";
import { waitForHeading } from "../support/app";
import { createCouple, loginAs } from "../support/seed";

/** 화면 맨 아래 설명 말풍선이 페이지를 늘리면 스크롤바가 생겼다 없어졌다 하며 화면이 떨림 */
test("마이 맨 아래 '홈 화면에 추가하는 방법' 말풍선을 열어도 페이지가 길어지지 않는다", async ({ page, context }) => {
  await loginAs(context, (await createCouple()).owner);
  await page.goto("/settings");
  await waitForHeading(page, "마이");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await height();
  await page.getByText("홈 화면에 추가하는 방법").getByRole("button", { name: "설명 보기" }).hover();
  const tip = page.getByRole("tooltip");
  await expect(tip).toContainText("Safari 공유 버튼");
  await expect(tip).toBeInViewport({ ratio: 1 });
  expect(await height()).toBe(before);
});
