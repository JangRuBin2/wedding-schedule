import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanName, contentOk, extLabel, fileMime, fileProblem, inlineOk, MAX_FILE, sizeLabel, pickFiles } from "./attach";

const bytes = (s: string) => new TextEncoder().encode(s);
const pdf = (size: number) => fileProblem({ name: "계약서.pdf", size, type: "application/pdf" });

test("첨부 파일: 확장자로 형식을 정하고 모르는 건 거절", () => {
  assert.equal(fileMime("계약서.PDF"), "application/pdf");
  assert.equal(fileMime("견적.hwp"), "application/x-hwp");
  assert.equal(fileMime("예산.xlsx")?.includes("spreadsheet"), true);
  assert.equal(fileMime("드레스.JPEG"), "image/jpeg");
  // html·svg 는 같은 주소에서 열리면 스크립트가 돌 수 있음
  for (const name of ["virus.exe", "page.html", "image.svg", "발표.pptx", "묶음.zip", "이름없음", "a.constructor"]) assert.equal(fileMime(name), null, name);
});

test("첨부 파일: 허용한 형식은 모두 통과", () => {
  for (const ext of ["pdf", "xlsx", "xls", "csv", "doc", "docx", "hwp", "hwpx", "txt", "jpg", "jpeg", "png", "webp", "gif"])
    assert.equal(fileProblem({ name: `파일.${ext}`, size: 10, type: fileMime(`파일.${ext}`)! }), null, ext);
});

test("첨부 파일: 5MB 까지는 되고 1바이트라도 넘으면 지금 크기와 함께 거절", () => {
  assert.equal(MAX_FILE, 5_242_880);
  assert.equal(pdf(MAX_FILE - 1), null);
  assert.equal(pdf(MAX_FILE), null);
  assert.equal(pdf(MAX_FILE + 1), "계약서.pdf: 파일당 최대 5MB까지 첨부할 수 있어요 (현재 5.1 MB)");
  assert.match(pdf(7.3 * 1024 * 1024)!, /현재 7\.3 MB/);
  assert.match(pdf(0)!, /빈 파일/);
  assert.match(pdf(NaN)!, /빈 파일/);
});

test("첨부 파일: 확장자와 MIME 이 다르면 거절, PC 마다 다르게 오는 값은 받음", () => {
  const p = (name: string, type: string) => fileProblem({ name, size: 1, type });
  assert.match(p("사진.pdf", "image/png")!, /형식이 달라요/);
  assert.match(p("가짜.jpg", "text/html")!, /형식이 달라요/);
  assert.match(p("실행.exe", "application/pdf")!, /첨부할 수 없어요/);
  assert.equal(p("견적.hwp", ""), null);
  assert.equal(p("견적.hwpx", "application/octet-stream"), null);
  assert.equal(p("목록.csv", "application/vnd.ms-excel"), null); // 엑셀이 깔린 윈도우
  assert.equal(p("견적.docx", "application/haansoftdocx"), null); // 한컴오피스가 깔린 윈도우
  assert.equal(p("메모.txt", "text/plain; charset=utf-8"), null);
});

test("첨부 파일: 이름만 바꾼 파일은 내용으로 거름", () => {
  const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const zip = new Uint8Array([0x50, 0x4b, 3, 4]);
  const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0]);
  assert.ok(contentOk("a.pdf", bytes("%PDF-1.7")));
  assert.ok(contentOk("a.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0])));
  assert.ok(contentOk("a.webp", bytes("RIFF0000WEBPVP8 ")));
  assert.ok(contentOk("a.gif", bytes("GIF89a")));
  assert.ok(contentOk("a.xlsx", zip) && contentOk("a.xlsx", ole)); // ole = 암호 건 문서
  assert.ok(contentOk("a.hwp", ole) && contentOk("a.hwpx", zip));
  assert.ok(contentOk("a.xls", ole) && contentOk("a.xls", bytes("<html><table>")));
  assert.ok(contentOk("a.csv", bytes("항목,금액")));
  for (const ext of ["pdf", "xlsx", "xls", "csv", "doc", "docx", "hwp", "hwpx", "txt", "jpg", "jpeg", "png", "webp", "gif"]) assert.ok(!contentOk(`a.${ext}`, exe), ext);
});

test("첨부 파일: 이름 정리·라벨·크기 표시·바로 열기", () => {
  assert.equal(cleanName("../../etc/passwd.pdf"), "passwd.pdf");
  assert.equal(cleanName('C:\\Users\\a\\"계약"서.pdf'), "계약서.pdf");
  const long = cleanName(`${"가".repeat(200)}.docx`);
  assert.equal(long.length, 120);
  assert.ok(long.endsWith(".docx"));
  assert.equal(extLabel({ name: "견적.hwp" }), "HWP");
  assert.equal(extLabel({ name: null }), "JPG");
  assert.equal(sizeLabel(900), "900B");
  assert.equal(sizeLabel(5 * 1024 * 1024), "5.0MB");
  assert.ok(inlineOk("application/pdf"));
  assert.ok(!inlineOk("application/zip"));
});

test("고르기: 못 붙이는 건 이유와 함께 빼고, 남은 자리까지만 받는다", () => {
  const f = (name: string, size = 10) => ({ name, size, type: "" });
  const r = pickFiles([f("a.pdf"), f("b.zip"), f("c.pdf"), f("d.pdf")], 2);
  assert.deepEqual(r.fit.map((x) => x.name), ["a.pdf", "c.pdf"]);
  assert.equal(r.problems.length, 2);
  assert.match(r.problems[0], /b\.zip/);
  assert.match(r.problems[1], /10개까지/);
});
