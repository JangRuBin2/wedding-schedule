"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { moveBudgetMoney } from "@/app/actions";
import { budgetHref, groupsOf } from "@/lib/budget-groups";
import { won } from "@/lib/money";

type Cat = { id: string; name: string; budget: number; group: string };
/** 옮길 수 있는 기록 하나. key 는 'g:항목 id' 또는 (안 묶인 옛 기록) 'x:결제 id' */
export type MoveItem = { key: string; title: string; amount: number; category: string };

/** 어디서·어디로 카테고리를 고르고, 예산 금액(만 원)과 결제·지출 기록 중 옮길 것을 정함. 둘 중 하나만 옮겨도 됨 */
export function MoveMoney({ categories, items, from }: { categories: Cat[]; items: MoveItem[]; from: string | null }) {
  const router = useRouter();
  const [src, setSrc] = useState("");
  const [dst, setDst] = useState("");
  const [man, setMan] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const source = categories.find((c) => c.id === src);
  const target = categories.find((c) => c.id === dst);
  const mine = source ? items.filter((i) => i.category === source.name) : [];
  const amount = Number(man) || 0;
  const over = !!source && amount * 10_000 > source.budget;

  const save = () =>
    start(async () => {
      setError("");
      try {
        const r = await moveBudgetMoney({ from: src, to: dst, man: amount, items: picked });
        if (!r.ok) return setError(r.error);
        // 분류를 보다가 왔으면 옮겨 간 분류로
        router.push(budgetHref(from && target ? target.group : null));
      } catch {
        setError("옮기지 못했어요. 다시 시도해 주세요");
      }
    });

  return (
    <form
      className="card space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) save();
      }}
    >
      <CategorySelect
        label="어디서"
        value={src}
        categories={categories}
        onChange={(id) => {
          setSrc(id);
          if (id === dst) setDst("");
          setMan("");
          setPicked([]);
        }}
      />
      <CategorySelect label="어디로" value={dst} categories={categories.filter((c) => c.id !== src)} onChange={setDst} />

      {source && (
        <>
          <label className="block space-y-1.5">
            <span className="label flex justify-between">
              옮길 예산 <span className="num">지금 예산 {won(source.budget)}</span>
            </span>
            <span className="relative block">
              <input
                inputMode="numeric"
                aria-label="옮길 예산"
                value={man ? Number(man).toLocaleString("ko-KR") : ""}
                placeholder="0"
                disabled={!source.budget}
                onChange={(e) => setMan(e.target.value.replace(/[^\d]/g, "").slice(0, 7))}
                aria-invalid={over}
                className="input num pr-14 font-bold disabled:opacity-50"
              />
              <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[14px] text-sub">만 원</span>
            </span>
            {over && <span className="block text-[13px] font-semibold text-spend">지금 예산보다 많이 옮길 수 없어요</span>}
          </label>

          <fieldset>
            <legend className="label mb-1">옮길 결제·지출</legend>
            {mine.length > 0 ? (
              <ul className="ledger">
                {mine.map((i) => (
                  <li key={i.key}>
                    <label className="flex cursor-pointer items-center gap-3 py-3">
                      <input
                        type="checkbox"
                        checked={picked.includes(i.key)}
                        onChange={(e) => setPicked((p) => (e.target.checked ? [...p, i.key] : p.filter((k) => k !== i.key)))}
                        className="h-[18px] w-[18px] shrink-0 accent-save"
                      />
                      <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{i.title}</span>
                      <span className="num shrink-0 text-[13px] text-sub">{i.amount ? won(i.amount) : "금액 미정"}</span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-sub">이 카테고리에 기록한 결제·지출이 없어요</p>
            )}
          </fieldset>
        </>
      )}

      {error && <p role="alert" className="text-[13px] font-semibold text-spend">{error}</p>}
      <button type="submit" className="btn w-full disabled:opacity-50" disabled={pending || !src || !dst || over || (!amount && !picked.length)}>
        {pending ? "옮기는 중…" : "옮기기"}
      </button>
    </form>
  );
}

function CategorySelect({ label, value, categories, onChange }: { label: string; value: string; categories: Cat[]; onChange: (id: string) => void }) {
  const groups = groupsOf(categories.map((c) => ({ name: c.name, budgetGroup: c.group })));
  return (
    <label className="block space-y-1.5">
      <span className="label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="select w-full">
        <option value="">카테고리 고르기</option>
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {categories
              .filter((c) => c.group === g)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
