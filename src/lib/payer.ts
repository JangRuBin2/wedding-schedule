/** 결제자(누구 돈으로 냈는지). 이름 그대로 저장. '결제 완료'를 누른 사람(paidBy)과는 다름. DB 에 안 닿음 */
export const JOINT_PAYER = "공동";
export const NO_PAYER = "미지정";
export const MAX_PAYER = 20;

/** 저장할 결제자. 비었거나 '미지정'이면 null */
export function cleanPayer(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().slice(0, MAX_PAYER).trim() : "";
  return s && s !== NO_PAYER ? s : null;
}

/** 고를 수 있는 결제자: 우리 둘 → 공동 → 직접 적었던 이름 */
export const payerOptions = (names: string[], used: (string | null)[]): string[] => [
  ...new Set([...names, JOINT_PAYER, ...used.filter((u): u is string => !!u)]),
];

/** 결제자별 낸 돈·낼 돈. options 순서대로, 기록이 없는 사람은 빼고 '미지정'은 맨 끝 */
export function payerSummary(xs: { payer: string | null; amount: number | null; paid: boolean }[], options: string[]) {
  return [...options, null]
    .map((payer) => {
      const mine = xs.filter((x) => x.payer === payer);
      const sum = (paid: boolean) => mine.reduce((n, x) => n + (x.paid === paid ? x.amount ?? 0 : 0), 0);
      return { name: payer ?? NO_PAYER, count: mine.length, paid: sum(true), planned: sum(false) };
    })
    .filter((r) => r.count > 0);
}
