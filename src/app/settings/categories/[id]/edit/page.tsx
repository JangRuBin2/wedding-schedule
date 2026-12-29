import { notFound } from "next/navigation";
import { scoped } from "@/lib/tenant";
import { FALLBACK_CATEGORY } from "@/lib/meta";
import { won } from "@/lib/money";
import { CategoryFields } from "@/components/CategoryFields";
import { DeleteCategory } from "@/components/DeleteCategory";
import { SaveForm } from "@/components/SaveForm";
import { WriteHeader } from "@/components/WriteHeader";
import { updateCategory } from "../../../../actions";

export const dynamic = "force-dynamic";

export default async function EditCategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const db = await scoped();
  const { id } = await params;
  const c = await db.category.findUnique({ where: { id } });
  if (!c) notFound();
  const isFallback = c.name === FALLBACK_CATEGORY;
  const [used, pays] = await Promise.all([
    db.event.count({ where: { category: c.name } }),
    db.expense.aggregate({ where: { category: c.name }, _count: true, _sum: { amount: true } }),
  ]);
  const linked = [used > 0 && `이벤트 ${used}개`, pays._count > 0 && `결제·지출 ${pays._count}건`].filter(Boolean).join(", ");
  return (
    <main className="space-y-6">
      <WriteHeader back="/settings/categories" backLabel="취소" title="카테고리 수정" sub={linked ? `이 카테고리를 쓰는 곳: ${linked}. 이름을 바꾸면 함께 바뀌어요` : undefined} />
      <SaveForm action={updateCategory}>
        <input type="hidden" name="id" value={c.id} />
        <CategoryFields name={c.name} color={c.color} lockName={isFallback} />
      </SaveForm>
      {!isFallback && (
        <DeleteCategory
          id={c.id}
          name={c.name}
          lines={[
            ...(used > 0 ? [`이벤트 ${used}개 (할 일·사진·첨부 포함)`] : []),
            ...(pays._count > 0 ? [`결제·지출 ${pays._count}건${pays._sum.amount ? ` · ${won(pays._sum.amount)}` : ""} (첨부 포함)`] : []),
            ...(c.budget > 0 ? [`정해 둔 예산 ${won(c.budget)}`] : []),
          ]}
        />
      )}
    </main>
  );
}
