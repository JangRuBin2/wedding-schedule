/**
 * 첨부 파일 규칙 (이벤트·결제·할 일·메모 첨부, 브라우저·서버 공통). 아래 확장자만, 그대로 5MB 까지.
 * 확장자·브라우저가 알려 준 MIME 을 같이 보고, 서버는 다 받은 뒤 파일 앞부분까지 확인함 (contentOk).
 * 저장·보여 줄 때 Content-Type 은 브라우저 값 대신 이 표대로
 */
export const MAX_FILE = 5 * 1024 * 1024;
/** 한 번에 보내는 조각 (Vercel 요청 한도 4.5MB 안) */
export const CHUNK = 2 * 1024 * 1024;
/** 이벤트·결제·할 일·메모 하나에 붙일 수 있는 수 */
export const MAX_ATTACHMENTS = 10;

/** 첨부가 붙는 곳: 이벤트 · 결제 · 할 일 · 메모 */
export type AttachScope = "event" | "budget" | "task" | "note";

const OOXML = "application/vnd.openxmlformats-officedocument";
/** 확장자 → [저장할 MIME, 브라우저·OS 에 따라 대신 올 수 있는 MIME…] */
const TYPES: Record<string, string[]> = {
  pdf: ["application/pdf", "application/x-pdf"],
  xlsx: [`${OOXML}.spreadsheetml.sheet`],
  xls: ["application/vnd.ms-excel", "application/msexcel", "application/x-msexcel"],
  csv: ["text/csv; charset=utf-8", "application/csv", "text/x-csv", "text/comma-separated-values", "text/plain", "application/vnd.ms-excel"],
  doc: ["application/msword"],
  docx: [`${OOXML}.wordprocessingml.document`],
  hwp: ["application/x-hwp", "application/hwp", "application/haansofthwp", "application/vnd.hancom.hwp"],
  hwpx: ["application/hwp+zip", "application/haansofthwpx", "application/vnd.hancom.hwpx", "application/zip", "application/x-zip-compressed"],
  txt: ["text/plain; charset=utf-8"],
  jpg: ["image/jpeg", "image/jpg", "image/pjpeg"],
  jpeg: ["image/jpeg", "image/jpg", "image/pjpeg"],
  png: ["image/png", "image/x-png"],
  webp: ["image/webp"],
  gif: ["image/gif"],
};
const bare = (mime: string) => mime.split(";")[0].trim().toLowerCase();

/** 화면 안내 문구 */
export const ATTACH_HINT = "PDF · 엑셀 · 한글 · 워드 · 이미지 · 파일당 최대 5MB";

/** input accept 값 */
export const ACCEPT = Object.entries(TYPES)
  .flatMap(([ext, [mime]]) => [`.${ext}`, bare(mime)])
  .filter((v, i, all) => all.indexOf(v) === i)
  .join(",");

/** 고른 파일 중 붙일 수 있는 것(남은 자리까지)과, 못 붙이는 이유 */
export function pickFiles<T extends { name: string; size: number; type: string }>(picked: T[], room: number): { fit: T[]; problems: string[] } {
  const problems: string[] = [];
  const ok = picked.filter((f) => {
    const p = fileProblem(f);
    if (p) problems.push(p);
    return !p;
  });
  const fit = ok.slice(0, Math.max(0, room));
  if (ok.length > fit.length) problems.push(`첨부는 하나에 ${MAX_ATTACHMENTS}개까지예요. ${fit.length}개만 추가했어요`);
  return { fit, problems };
}

export const extOf = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? "").toLowerCase();

/** 받을 수 있는 확장자면 Content-Type, 아니면 null */
export const fileMime = (name: string) => (Object.hasOwn(TYPES, extOf(name)) ? TYPES[extOf(name)][0] : null);

export const isImageMime = (mime: string) => mime.startsWith("image/");

/** 브라우저가 알려 준 MIME 이 확장자와 맞는지. 모르는 형식(한글 등)은 비어 있거나 octet-stream 으로 오고, 한컴오피스가 깔린 PC 는 haansoft… 로 옴 */
function mimeOk(ext: string, type: string) {
  const t = bare(type);
  return !t || t === "application/octet-stream" || t === `application/haansoft${ext}` || TYPES[ext].some((m) => bare(m) === t);
}

/** 올리기 전 검사 (브라우저·서버 공통). 문제가 있으면 보여 줄 문구, 없으면 null */
export function fileProblem(f: { name: string; size: number; type: string }): string | null {
  if (!fileMime(f.name)) return `${f.name}: 이 형식은 첨부할 수 없어요 (PDF·엑셀·CSV·한글·워드·TXT·이미지만 가능)`;
  if (!mimeOk(extOf(f.name), f.type)) return `${f.name}: 확장자와 파일 형식이 달라요`;
  if (!(f.size > 0)) return `${f.name}: 빈 파일이에요`;
  // 5MB 를 조금 넘어도 '현재 5.0 MB' 로 보이지 않게 올림
  if (f.size > MAX_FILE) return `${f.name}: 파일당 최대 5MB까지 첨부할 수 있어요 (현재 ${(Math.ceil((f.size / 1024 / 1024) * 10) / 10).toFixed(1)} MB)`;
  return null;
}

/** 내용 앞부분이 확장자와 맞는지 (이름·MIME 만 바꾼 파일 거르기) */
export function contentOk(name: string, b: Uint8Array): boolean {
  const at = (sig: string | number[], from = 0) => [...sig].every((c, i) => b[from + i] === (typeof c === "string" ? c.charCodeAt(0) : c));
  const ole = at([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const zip = at([0x50, 0x4b, 0x03, 0x04]);
  // 글자 파일: UTF-16(BOM 있음)이거나 앞부분에 NUL 이 없음
  const plain = at([0xff, 0xfe]) || at([0xfe, 0xff]) || !b.subarray(0, 512).includes(0);
  switch (extOf(name)) {
    case "pdf":
      return new TextDecoder("latin1").decode(b.subarray(0, 1024)).includes("%PDF-");
    case "jpg":
    case "jpeg":
      return at([0xff, 0xd8, 0xff]);
    case "png":
      return at([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "gif":
      return at("GIF8");
    case "webp":
      return at("RIFF") && at("WEBP", 8);
    case "hwpx":
      return zip;
    case "docx":
    case "xlsx":
      return zip || ole; // 암호를 건 문서는 옛 형식(OLE)으로 감싸짐
    case "hwp":
      return ole || at("HWP Document File");
    case "doc":
      return ole || at("{\\rtf");
    case "xls":
      return ole || plain; // 은행·쇼핑몰이 주는 .xls 는 HTML·글자인 경우가 많음 (늘 내려받기로만 열림)
    case "csv":
    case "txt":
      return plain;
    default:
      return false;
  }
}

/** 저장할 파일 이름(표시용): 경로·제어 문자 빼고 120자까지 (확장자는 남김) */
export function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const s = base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "").trim();
  if (s.length <= 120) return s || "file";
  const ext = extOf(s);
  return `${s.slice(0, 120 - ext.length - 1)}.${ext}`;
}

/** 목록의 확장자 라벨. 이름 없이 저장된 예전 이미지는 JPG */
export const extLabel = (f: { name: string | null }) => (f.name ? extOf(f.name).toUpperCase() || "파일" : "JPG");

export function sizeLabel(n: number): string {
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)}KB`;
  return `${(n / 1024 / 1024).toFixed(1)}MB`;
}

/** 브라우저에서 바로 열어 보여 줘도 되는 형식 (나머지는 내려받기) */
export const inlineOk = (mime: string) => isImageMime(mime) || mime === "application/pdf";
