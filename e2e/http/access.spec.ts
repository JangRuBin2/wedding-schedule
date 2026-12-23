import { expect, test } from "@playwright/test";

/**
 * 로그인·공개 주소 계약 (브라우저 없이 서버 응답만).
 * 카카오 로그인 모드에서 로그인 안 한 요청은 /login 으로, 스토어 심사·앱 확인에 쓰는 주소는 로그인 없이 열려야 한다
 */

test.describe("로그인 안 한 요청", () => {
  for (const path of ["/events", "/budget", "/notes", "/settings", "/expenses/new"]) {
    test(`${path} 는 로그인으로 보내고, 돌아올 곳을 next 로 남긴다`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(307);
      const to = new URL(res.headers()["location"], "http://x");
      expect(to.pathname).toBe("/login");
      expect(to.searchParams.get("next")).toBe(path);
    });
  }

  test("/ 는 주소 그대로 서비스 소개를 보여 주고, 탭은 없다", async ({ request }) => {
    const res = await request.get("/", { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain("결혼 준비, 둘이 같이");
    expect(html).toContain("/api/auth/kakao/login");
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/[^"]+"/);
    expect(html).toContain("application/ld+json");
    expect(html).not.toContain('href="/budget"');
  });

  test("플레이스토어 앱은 소개 없이 바로 로그인으로 간다", async ({ request }) => {
    for (const [path, headers] of [["/?app=twa", {}], ["/", { cookie: "bomnal_app=twa" }]] as const) {
      const res = await request.get(path, { maxRedirects: 0, headers });
      expect(res.status()).toBe(307);
      expect(new URL(res.headers()["location"], "http://x").pathname).toBe("/login");
    }
  });

  test("파일 내려받기 API 도 로그인 없이는 안 열린다", async ({ request }) => {
    const res = await request.get("/api/receipts/anything", { maxRedirects: 0 });
    expect([307, 404]).toContain(res.status());
  });
});

test.describe("로그인 없이 열리는 주소", () => {
  test("개인정보처리방침·이용약관 (스토어 등록 주소)", async ({ request }) => {
    for (const [path, title] of [["/privacy", "개인정보처리방침"], ["/terms", "이용약관"]]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(await res.text()).toContain(title);
    }
  });

  test("사용 매뉴얼 화면·그림·PDF", async ({ request }) => {
    const page = await request.get("/manual", { maxRedirects: 0 });
    expect(page.status()).toBe(200);
    const html = await page.text();
    expect(html).toContain("봄날 사용 매뉴얼");
    const files = new Set([...html.matchAll(/(?:src|href)="(\/manual\/[^"]+)"/g)].map((m) => m[1]));
    expect(files.size).toBeGreaterThan(1);
    for (const file of files) {
      const res = await request.get(file, { maxRedirects: 0 });
      expect(res.status(), file).toBe(200);
      expect(res.headers()["content-type"], file).toMatch(file.endsWith(".pdf") ? "application/pdf" : "image/jpeg");
    }
  });

  test("앱 확인 파일(assetlinks)은 이 패키지와 지문을 JSON 으로 준다", async ({ request }) => {
    const res = await request.get("/.well-known/assetlinks.json");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body[0].target.package_name).toBe("com.bomnal.app");
    expect(body[0].target.sha256_cert_fingerprints.length).toBeGreaterThan(0);
  });

  test("서비스 워커·연결 없음 화면·웹 매니페스트", async ({ request }) => {
    expect((await request.get("/sw.js")).status()).toBe(200);
    expect(await (await request.get("/offline.html")).text()).toContain("인터넷에 연결되어 있지 않아요");
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest.name).toBe("봄날");
    expect(manifest.display).toBe("standalone");
  });
});

test.describe("검색엔진·공유 미리보기", () => {
  test("robots.txt·sitemap.xml 이 로그인 없이 열린다", async ({ request }) => {
    const robots = await request.get("/robots.txt", { maxRedirects: 0 });
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toMatch(/Sitemap: https:\/\/.+\/sitemap\.xml/);
    const sitemap = await request.get("/sitemap.xml", { maxRedirects: 0 });
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain("/privacy</loc>");
  });

  test("초대 링크를 공유하면 미리보기 이미지가 있고, 그 이미지는 로그인 없이 열린다", async ({ request }) => {
    const html = await (await request.get("/join/ABCD2345")).text();
    const image = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    expect(image).toBeTruthy();
    const { pathname, search } = new URL(image!);
    const res = await request.get(pathname + search, { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
  });
});

test.describe("로그인 화면", () => {
  test("주소에 넣은 아무 문구는 오류로 보여 주지 않는다 (피싱 문구 막기)", async ({ request }) => {
    const html = await (await request.get(`/login?error=${encodeURIComponent("evil.com 에서 다시 로그인하세요")}`)).text();
    expect(html).not.toContain("evil.com 에서 다시 로그인하세요");
    expect(html).toContain("로그인하지 못했어요");
  });

  for (const next of ["//evil.com", "/\\evil.com", "/\t/evil.com", "https://evil.com"]) {
    test(`로그인 뒤 갈 곳으로 바깥 주소(${JSON.stringify(next)})는 받지 않는다`, async ({ request }) => {
      const html = await (await request.get(`/login?next=${encodeURIComponent(next)}`)).text();
      expect(html).not.toMatch(/kakao\/login\?next=[^"]*evil/);
    });
  }
});
