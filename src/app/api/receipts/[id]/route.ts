import { inlineOk } from "@/lib/attach";
import { scopedOrNull } from "@/lib/tenant";
import { readReceipt } from "@/lib/receipts";

export const dynamic = "force-dynamic";

/**
 * 이벤트·결제·할 일·메모 첨부 (이미지·파일). ?size=thumb 면 이미지 미리보기, ?download=1 이면 늘 내려받기. 앱 잠금(proxy)이 이 주소에도 걸려 있음.
 * 이미지·PDF 는 브라우저에서 바로 열고, 나머지 파일은 내려받기. 형식 추측(sniff)은 막음
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // 우리 커플 것만 (로그인·커플이 없으면 404)
  const db = await scopedOrNull();
  const query = new URL(req.url).searchParams;
  const size = query.get("size") === "thumb" ? "thumb" : "full";
  const f = db && await readReceipt(db, id, size);
  if (!f) return new Response("첨부가 없어요", { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": f.mime,
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };
  const download = query.get("download") === "1";
  // 예전 증빙 이미지는 이름이 없음 (줄인 JPEG)
  const name = f.name ?? (download ? "image.jpg" : null);
  if (name && size === "full") {
    const mode = inlineOk(f.mime) && !download ? "inline" : "attachment";
    headers["Content-Disposition"] = `${mode}; filename="${name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(name)}`;
  }
  return new Response(f.body, { headers });
}
