import { payerOptions } from "./payer";
import { getCouple, type ScopedDb } from "./tenant";

/** 결제·지출 작성 화면에서 고를 결제자 (우리 둘·공동·전에 직접 적은 이름) */
export async function getPayers(db: ScopedDb): Promise<string[]> {
  const [couple, used] = await Promise.all([
    getCouple(),
    db.expense.findMany({ where: { payer: { not: null } }, distinct: ["payer"], orderBy: { payer: "asc" }, select: { payer: true } }),
  ]);
  return payerOptions(couple?.names ?? [], used.map((u) => u.payer));
}
