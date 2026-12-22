"use client";
import { useState, useTransition } from "react";
import { moveExpenseCategory } from "@/app/actions";
import { groupsOf } from "@/lib/budget-groups";
import { colorOf } from "@/lib/meta";
import { CategoryDot } from "./CategoryDot";

type Cat = { name: string; color: string; group: string };

/** 결제 상세의 카테고리. 누르면 그 자리에서 다른 카테고리(다른 분류도)로 금액을 바로 옮김. 잘못 골랐으면 되돌리기 */
export function MoveMoney({ id, value, categories }: { id: string; value: string; categories: Cat[] }) {
  const [current, setCurrent] = useState(value);
  const [before, setBefore] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  const groups = groupsOf(categories.map((c) => ({ name: c.name, budgetGroup: c.group })));

  const move = (to: string, undo = false) => {
    const from = current;
    setCurrent(to);
    setBefore(null);
    setError(false);
    start(async () => {
      const ok = await moveExpenseCategory(id, to).catch(() => false);
      if (ok) return setBefore(undo ? null : from);
      setCurrent(from);
      setError(true);
    });
  };

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <span className="relative flex items-center">
        <CategoryDot color={colorOf(categories, current)} className="pointer-events-none absolute left-3 h-2 w-2" />
        <select value={current} onChange={(e) => move(e.target.value)} disabled={pending} aria-label="카테고리" className="select !py-2 !pl-7">
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {categories
                .filter((c) => c.group === g)
                .map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </span>
      <span role="status" className="text-[13px] text-sub">
        {pending ? "옮기는 중…" : error ? "옮기지 못했어요. 다시 골라 주세요" : before && "옮겼어요"}
      </span>
      {before && !pending && (
        <button type="button" onClick={() => move(before, true)} className="py-2 text-[13px] font-semibold text-save underline underline-offset-2">
          되돌리기
        </button>
      )}
    </div>
  );
}
