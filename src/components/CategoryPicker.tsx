"use client";
import { useState, useTransition } from "react";
import { addBudgetCategory } from "@/app/actions";
import type { CategoryInfo } from "@/lib/meta";

/**
 * 카테고리 고르기 칩 (작성 화면). 라디오라서 키보드로도 고를 수 있음.
 * '+ 카테고리'로 화면을 떠나지 않고 추가하면 바로 골라짐 (적던 내용은 그대로).
 * 작성 폼 안에 들어가서 form 을 또 쓰지 않고 버튼·엔터로 추가
 */
export function CategoryPicker({ categories, value }: { categories: CategoryInfo[]; value?: string }) {
  const [current, setCurrent] = useState(categories.some((c) => c.name === value) ? value : categories.at(-1)?.name);
  const [added, setAdded] = useState<CategoryInfo[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [adding, start] = useTransition();
  // 추가한 뒤 서버 목록이 새로 오면 거기에도 들어 있어서 겹치는 건 뺌
  const list = [...categories, ...added.filter((a) => !categories.some((c) => c.name === a.name))];

  const pick = (n: string) => {
    setCurrent(n);
    setName("");
    setOpen(false);
  };
  const add = () => {
    const v = name.trim();
    if (!v || adding) return;
    if (list.some((c) => c.name === v)) return pick(v); // 이미 있으면 그걸 고름
    setError("");
    start(async () => {
      try {
        const cat = await addBudgetCategory(v);
        setAdded((prev) => [...prev, { name: cat.name, color: cat.color }]);
        pick(cat.name);
      } catch {
        setError("카테고리를 추가하지 못했어요. 다시 시도해 주세요");
      }
    });
  };

  return (
    <fieldset className="space-y-1.5">
      <legend className="label mb-1.5">카테고리</legend>
      <div className="flex flex-wrap gap-2">
        {list.map((c) => (
          <label key={c.name} className="chip">
            <input type="radio" name="category" value={c.name} checked={c.name === current} onChange={() => setCurrent(c.name)} />
            <span className="h-2 w-2 rounded-full" style={{ background: c.color }} aria-hidden />
            {c.name}
          </label>
        ))}
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="chip !bg-transparent !text-save">
          + 카테고리
        </button>
      </div>
      {open && (
        <div className="flex gap-2 pt-1">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault(); // 작성 폼이 저장되지 않게
              if (!e.nativeEvent.isComposing) add();
            }}
            placeholder="새 카테고리 (예: 혼수)"
            maxLength={20}
            autoFocus
            aria-label="새 카테고리 이름"
            className="input min-w-0 flex-1"
          />
          <button type="button" onClick={add} disabled={!name.trim() || adding} className="btn-ghost shrink-0 !bg-save-soft !py-[12px] !text-save disabled:opacity-50">
            {adding ? "추가 중…" : "+ 추가"}
          </button>
        </div>
      )}
      {error && <p role="alert" className="text-[13px] font-semibold text-spend">{error}</p>}
    </fieldset>
  );
}
