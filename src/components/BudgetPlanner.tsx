"use client";
import { useMemo, useState, useTransition } from "react";
import { addBudgetCategory, renameBudgetGroup, saveBudgetPlan } from "@/app/actions";
import { FALLBACK_CATEGORY } from "@/lib/meta";
import { allocate, MAX_TOTAL_MAN, MIN_TOTAL_MAN, movePct, planOf, recommendedPct, setAmount } from "@/lib/allocate";
import { cleanGroup, groupsOf, MAX_GROUP_NAME } from "@/lib/budget-groups";

type Cat = { id: string; name: string; color: string; budget: number };
/** 분류 하나의 예산: 총예산(만 원)과 카테고리별 비율·고정 (categories 와 같은 순서) */
type Plan = { group: string; categories: Cat[]; total: number; pct: number[]; locked: boolean[] };

/** '기타'는 늘 맨 끝이라 새로 들어온 카테고리는 그 앞에 (서버 순서와 같게) */
const insertAt = (cats: Cat[]) => {
  const at = cats.findIndex((c) => c.name === FALLBACK_CATEGORY);
  return at < 0 ? cats.length : at;
};
const insert = <T,>(arr: T[], pos: number, v: T) => [...arr.slice(0, pos), v, ...arr.slice(pos)];

function initialPlans(cats: (Cat & { group: string })[]): Plan[] {
  const groups = groupsOf(cats.map((c) => ({ name: c.name, budgetGroup: c.group })));
  return groups.map((group) => {
    const categories = cats.filter((c) => c.group === group);
    const total = Math.round(categories.reduce((s, c) => s + c.budget, 0) / 10_000);
    const pct = total ? categories.map((c) => (c.budget / 10_000 / total) * 100) : recommendedPct(categories.map((c) => c.name));
    return { group, categories, total, pct, locked: categories.map(() => false) };
  });
}

/**
 * 예산 나누기 (작성 화면). 분류(결혼식·신혼집 …)를 골라 그 분류의 총예산(만 원)을 적고 카테고리마다 슬라이더로 비율을 정함.
 * 하나를 올리면 잠그지 않은 나머지가 비율대로 줄어서 분류 안 합계는 늘 100%, 금액 합계는 늘 그 분류 총예산과 같음.
 * 금액을 직접 적으면 그 칸이 고정됨(setAmount). 맨 아래에서 카테고리를 이름만 적어 바로 추가하거나 다른 분류에서 가져옴(금액도 같이).
 * 모든 분류를 한 번에 저장. 분류를 합친 총예산은 100만 원부터
 */
export function BudgetPlanner({ categories: initialCats, from }: { categories: (Cat & { group: string })[]; from: string | null }) {
  const [plans, setPlans] = useState<Plan[]>(() => initialPlans(initialCats));
  const [active, setActive] = useState<string>(from ?? plans[0].group);
  // 분류를 보다가 왔는지 (저장 뒤 돌아갈 곳). 이름을 바꾸면 from 은 없는 분류가 되니까 처음 값을 기억
  const [fromGroup] = useState(!!from);
  const plan = plans.find((p) => p.group === active) ?? plans[0];
  const { categories, total, pct, locked } = plan;
  const names = categories.map((c) => c.name);
  /** 지금 보는 분류만 고침 */
  const patch = (fn: (p: Plan) => Partial<Plan>) => setPlans((ps) => ps.map((p) => (p.group === plan.group ? { ...p, ...fn(p) } : p)));
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [newName, setNewName] = useState("");
  const [adding, startAdding] = useTransition();
  // 분류 이름 칸: 추가하는 중인지 바꾸는 중인지
  const [groupForm, setGroupForm] = useState<"add" | "rename" | null>(null);
  const [groupName, setGroupName] = useState("");
  const [renaming, startRenaming] = useTransition();

  const amounts = useMemo(() => allocate(total, pct), [total, pct]);
  // 카테고리가 없는 분류에 적은 총예산은 저장할 곳이 없어서 합계에서 뺌
  const grand = plans.reduce((s, p) => s + (p.categories.length ? p.total : 0), 0);
  const tooSmall = grand > 0 && grand < MIN_TOTAL_MAN;
  const tooBig = grand > MAX_TOTAL_MAN;
  const others = plans.filter((p) => p.group !== plan.group && p.categories.length > 0);

  const openGroupForm = (mode: "add" | "rename") => {
    setGroupForm((m) => (m === mode ? null : mode));
    setGroupName(mode === "rename" ? plan.group : "");
    setError("");
  };
  const renameGroup = () => {
    const g = cleanGroup(groupName);
    const old = plan.group;
    if (!g) return setError("다른 분류 이름을 입력해 주세요");
    if (g === old) return setGroupForm(null);
    if (plans.some((p) => p.group === g)) return setError(`'${g}' 분류가 이미 있어요`);
    setError("");
    startRenaming(async () => {
      try {
        await renameBudgetGroup(old, g);
        setPlans((ps) => ps.map((p) => (p.group === old ? { ...p, group: g } : p)));
        setActive(g);
        setGroupForm(null);
      } catch {
        setError("분류 이름을 바꾸지 못했어요. 다시 시도해 주세요");
      }
    });
  };
  const addGroup = () => {
    const g = cleanGroup(groupName);
    if (!g) return setError("다른 분류 이름을 입력해 주세요");
    setPlans((ps) => (ps.some((p) => p.group === g) ? ps : [...ps, { group: g, categories: [], total: 0, pct: [], locked: [] }]));
    setActive(g);
    setGroupForm(null);
    setError("");
  };

  /** 다른 분류의 카테고리를 지금 분류로. 금액은 그대로 따라오고 두 분류의 총예산이 그만큼 바뀜 */
  const bring = (id: string) => {
    const src = plans.find((p) => p.categories.some((c) => c.id === id));
    if (!src || src.group === plan.group) return;
    const i = src.categories.findIndex((c) => c.id === id);
    const cat = src.categories[i];
    const srcAmounts = allocate(src.total, src.pct);
    const drop = <T,>(arr: T[]) => arr.filter((_, j) => j !== i);
    const pos = cat.name === FALLBACK_CATEGORY ? categories.length : insertAt(categories);
    const left = drop(src.categories);
    const joined = insert(categories, pos, cat);
    setPlans((ps) =>
      ps.map((p) =>
        p.group === src.group
          ? { ...p, categories: left, locked: drop(src.locked), ...planOf(left.map((c) => c.name), drop(srcAmounts)) }
          : p.group === plan.group
            ? { ...p, categories: joined, locked: insert(locked, pos, false), ...planOf(joined.map((c) => c.name), insert(amounts, pos, srcAmounts[i])) }
            : p,
      ),
    );
    setChanged(true);
  };

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="label mb-1.5">분류</legend>
        <div className="flex flex-wrap gap-2">
          {plans.map((p) => (
            <label key={p.group} className="chip">
              <input type="radio" name="budget-group" value={p.group} checked={p.group === plan.group}
                disabled={renaming}
                onChange={() => {
                  setActive(p.group);
                  setGroupForm(null);
                }}
              />
              {p.group}
            </label>
          ))}
          <button type="button" onClick={() => openGroupForm("add")} disabled={renaming} aria-expanded={groupForm === "add"} className="chip !bg-transparent !text-save">
            + 분류
          </button>
          <button type="button" onClick={() => openGroupForm("rename")} disabled={renaming} aria-expanded={groupForm === "rename"} className="chip !bg-transparent !text-save">
            이름 바꾸기
          </button>
        </div>
        {groupForm && (
          <form
            key={groupForm}
            className="mt-2.5 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (groupForm === "add") addGroup();
              else if (!renaming) renameGroup();
            }}
          >
            <input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="새 분류 (예: 신혼여행)"
              maxLength={MAX_GROUP_NAME}
              autoFocus
              aria-label={groupForm === "add" ? "새 분류 이름" : `${plan.group} 분류의 새 이름`}
              className="input min-w-0 flex-1"
            />
            <button type="submit" disabled={!groupName.trim() || renaming} className="btn-ghost shrink-0 !bg-save-soft !py-[12px] !text-save disabled:opacity-50">
              {groupForm === "add" ? "+ 추가" : renaming ? "저장 중…" : "저장"}
            </button>
          </form>
        )}
      </fieldset>

      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 space-y-1.5">
          <span className="label">{plan.group} 총예산</span>
          <span className="relative block">
            <input
              inputMode="numeric"
              value={total ? total.toLocaleString("ko-KR") : ""}
              placeholder="예: 5,000"
              onChange={(e) => {
                const man = Math.min(MAX_TOTAL_MAN * 10, Number(e.target.value.replace(/[^\d]/g, "")) || 0);
                patch(() => ({ total: man }));
                setChanged(true);
              }}
              aria-invalid={tooSmall || tooBig}
              className="input num pr-14 text-[17px] font-bold"
            />
            <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[14px] text-sub">만 원</span>
          </span>
        </label>
        <button
          type="button"
          className="btn-ghost !bg-save-soft !py-[12px] !text-save"
          onClick={() => {
            patch(() => ({ pct: recommendedPct(names), locked: categories.map(() => false) }));
            setChanged(true);
          }}
        >
          추천 비율 적용
        </button>
      </div>
      {tooSmall && <p className="text-[13px] font-semibold text-spend">총예산은 {MIN_TOTAL_MAN}만 원 이상 입력해 주세요</p>}
      {tooBig && <p className="text-[13px] font-semibold text-spend">총예산은 최대 20억 원까지 입력할 수 있어요</p>}

      <ul className="space-y-4">
        {categories.map((c, i) => (
          <li key={c.id}>
            <div className="mb-2 flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{c.name}</span>
              <AmountInput
                label={`${c.name} 금액`}
                value={amounts[i]}
                onCommit={(man) => {
                  const r = setAmount(total, pct, locked, i, man);
                  patch(() => r);
                  setChanged(true);
                }}
              />
            </div>
            <div className="flex items-center gap-2.5">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(pct[i])}
                disabled={locked[i]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  patch((p) => ({ pct: movePct(p.pct, i, v, p.locked) }));
                  setChanged(true);
                }}
                aria-label={`${c.name} 비율`}
                className="range min-w-0 flex-1"
                style={{ "--c": c.color, "--p": `${pct[i]}%` } as React.CSSProperties}
              />
              <span className="num w-9 shrink-0 text-right text-[12px] text-sub">{Math.round(pct[i])}%</span>
              <button
                type="button"
                onClick={() => patch((p) => ({ locked: p.locked.map((l, j) => (j === i ? !l : l)) }))}
                aria-pressed={locked[i]}
                className={`w-10 shrink-0 text-right text-[11px] font-semibold ${locked[i] ? "text-save" : "text-faint"}`}
                title="고정하면 다른 항목을 움직여도 바뀌지 않아요"
              >
                {locked[i] ? "고정됨" : "고정"}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {categories.length === 0 && <p className="text-[14px] text-sub">아직 카테고리가 없어요. 아래에서 추가하거나 다른 분류에서 가져오세요</p>}

      <form
        className="flex gap-2 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          const name = newName.trim();
          if (!name || adding) return;
          startAdding(async () => {
            setError("");
            try {
              const cat = await addBudgetCategory(name, plan.group);
              patch((p) => {
                const pos = insertAt(p.categories);
                const next = insert(p.categories, pos, cat);
                // 비어 있던 분류의 첫 카테고리면 그 분류 예산을 다 가짐
                return { categories: next, pct: p.categories.length ? insert(p.pct, pos, 0) : [100], locked: insert(p.locked, pos, false) };
              });
              setNewName("");
            } catch (err) {
              setError(err instanceof Error ? err.message : "카테고리를 추가하지 못했어요");
            }
          });
        }}
      >
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="새 카테고리 (예: 혼수)"
          maxLength={20}
          aria-label="새 카테고리 이름"
          className="input min-w-0 flex-1"
        />
        <button type="submit" disabled={!newName.trim() || adding} className="btn-ghost shrink-0 !bg-save-soft !py-[12px] !text-save disabled:opacity-50">
          {adding ? "추가 중…" : "+ 추가"}
        </button>
      </form>
      {others.length > 0 && (
        <select value="" onChange={(e) => bring(e.target.value)} aria-label="다른 분류에서 가져오기" className="select w-full">
          <option value="">다른 분류에서 카테고리 가져오기</option>
          {others.map((p) => (
            <optgroup key={p.group} label={p.group}>
              {p.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
      {others.length > 0 && (
        <p className="flex items-baseline justify-between px-1 text-[13px]">
          <span className="text-sub">모든 분류 합계</span>
          <span className="num font-semibold">{grand.toLocaleString("ko-KR")}만 원</span>
        </p>
      )}

      {error && <p className="text-[13px] font-semibold text-spend">{error}</p>}
      <button
        type="button"
        className="btn w-full disabled:opacity-50"
        disabled={pending || !changed || grand < MIN_TOTAL_MAN || tooBig}
        onClick={() =>
          start(async () => {
            setError("");
            try {
              const all = plans.flatMap((p) => {
                const man = allocate(p.total, p.pct);
                return p.categories.map((c, i) => ({ id: c.id, man: man[i], group: p.group }));
              });
              // 분류를 보다가 왔으면 지금 고친 분류로, 전체를 보다가 왔으면 전체로
              await saveBudgetPlan(all, fromGroup ? plan.group : null);
            } catch (e) {
              if (e instanceof Error && !e.message.includes("NEXT_REDIRECT")) setError(e.message);
              else throw e;
            }
          })
        }
      >
        {pending ? "저장 중…" : !changed ? "변경 사항 없음" : "저장"}
      </button>
    </div>
  );
}

/**
 * 금액 직접 입력 (만 원). 적는 동안은 글자만 바꾸고, 칸을 벗어나거나 완료(엔터)를 누를 때 반영.
 * 칠 때마다 반영하면 '1'→'15'→'150' 사이에 다른 칸이 계속 출렁여서
 */
function AmountInput({ label, value, onCommit }: { label: string; value: number; onCommit: (man: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft.replace(/[^\d]/g, ""));
    setDraft(null);
    if (Number.isFinite(n) && n !== value) onCommit(n);
  };
  return (
    <span className="relative block w-[124px] shrink-0">
      <input
        inputMode="numeric"
        enterKeyHint="done"
        aria-label={label}
        value={draft ?? value.toLocaleString("ko-KR")}
        onFocus={(e) => {
          setDraft(value ? String(value) : "");
          requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, "").slice(0, 7))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        className="input num !py-2 pr-11 text-right text-[14px] font-bold"
      />
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[12px] text-sub">만 원</span>
    </span>
  );
}
