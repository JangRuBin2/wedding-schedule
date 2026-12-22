import { getCategories } from "@/lib/categories";
import { budgetHref, groupOf, groupsOf } from "@/lib/budget-groups";
import { scoped } from "@/lib/tenant";
import { MoveMoney, type MoveItem } from "@/components/MoveMoney";
import { WriteHeader } from "@/components/WriteHeader";

export const dynamic = "force-dynamic";

/** 금액 옮기기 (작성 화면). 카테고리의 예산 금액과 이미 기록한 결제·지출을 다른 카테고리(다른 분류도)로. ?group= 은 예산 탭에서 보던 분류 */
export default async function MoveMoneyPage({ searchParams }: { searchParams: Promise<{ group?: string | string[] }> }) {
  const db = await scoped();
  const [sp, cats, expenses] = await Promise.all([
    searchParams,
    getCategories(),
    db.expense.findMany({ orderBy: [{ date: "asc" }, { createdAt: "asc" }], select: { id: true, groupId: true, title: true, amount: true, category: true, group: { select: { title: true } } } }),
  ]);
  const from = groupsOf(cats).find((g) => g === sp.group) ?? null;
  // 계약금·잔금은 항목 하나로 묶어서 같이 옮김 (카테고리는 항목 기준). 안 묶인 옛 기록은 한 건씩
  const items = new Map<string, MoveItem>();
  for (const x of expenses) {
    const key = x.groupId ? `g:${x.groupId}` : `x:${x.id}`;
    const it = items.get(key);
    if (it) it.amount += x.amount ?? 0;
    else items.set(key, { key, title: x.group?.title ?? x.title, amount: x.amount ?? 0, category: x.category });
  }
  return (
    <main className="space-y-6">
      <WriteHeader
        back={budgetHref(from)}
        backLabel="취소"
        title="금액 옮기기"
        sub="정해 둔 예산이나 이미 기록한 결제·지출을 다른 카테고리로 옮겨요. 다른 분류의 카테고리로도 옮길 수 있어요"
      />
      <MoveMoney categories={cats.map((c) => ({ id: c.id, name: c.name, budget: c.budget, group: groupOf(c) }))} items={[...items.values()]} from={from} />
    </main>
  );
}
