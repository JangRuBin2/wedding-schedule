import { getCategories } from "@/lib/categories";
import { budgetHref, groupOf, groupsOf } from "@/lib/budget-groups";
import { BudgetPlanner } from "@/components/BudgetPlanner";
import { WriteHeader } from "@/components/WriteHeader";

export const dynamic = "force-dynamic";

/** 예산 나누기 (작성 화면). 분류(결혼식·신혼집 …)마다 총예산을 정하고 카테고리별로 슬라이더로 배분. ?group= 은 예산 탭에서 보던 분류 */
export default async function EditBudgetPage({ searchParams }: { searchParams: Promise<{ group?: string | string[] }> }) {
  const [sp, cats] = await Promise.all([searchParams, getCategories()]);
  const from = groupsOf(cats).find((g) => g === sp.group) ?? null;
  return (
    <main className="space-y-6">
      <WriteHeader
        back={budgetHref(from)}
        backLabel="취소"
        title="예산 설정"
        sub="결혼식·신혼집처럼 분류마다 예산을 따로 정해요. 총예산을 입력하고 슬라이더나 금액으로 카테고리별 예산을 나눠요. 금액을 직접 적거나 고정한 항목은 다른 항목을 움직여도 바뀌지 않아요"
      />
      <div className="card">
        <BudgetPlanner categories={cats.map((c) => ({ id: c.id, name: c.name, color: c.color, budget: c.budget, group: groupOf(c) }))} from={from} />
      </div>
    </main>
  );
}
