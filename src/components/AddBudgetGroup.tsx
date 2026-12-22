"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addBudgetGroup } from "@/app/actions";
import { budgetHref, MAX_GROUP_NAME } from "@/lib/budget-groups";

/** 예산 탭의 분류 칩 줄 끝 '+'. 이름만 적으면 바로 저장하고 새 분류로 이동 */
export function AddBudgetGroup() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" onClick={() => { setOpen((o) => !o); setError(""); }} aria-label="분류 추가" aria-expanded={open} className="chip !bg-transparent !text-save">
        +
      </button>
      {open && (
        <form
          className="flex w-full gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || pending) return;
            start(async () => {
              setError("");
              try {
                const r = await addBudgetGroup(name);
                if (!r.ok) return setError(r.error);
                setOpen(false);
                setName("");
                router.push(budgetHref(r.group));
              } catch {
                setError("분류를 추가하지 못했어요. 다시 시도해 주세요");
              }
            });
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="새 분류 (예: 신혼여행)"
            maxLength={MAX_GROUP_NAME}
            autoFocus
            aria-label="새 분류 이름"
            className="input min-w-0 flex-1"
          />
          <button type="submit" disabled={!name.trim() || pending} className="btn-ghost shrink-0 !bg-save-soft !py-[12px] !text-save disabled:opacity-50">
            {pending ? "추가 중…" : "추가"}
          </button>
        </form>
      )}
      {error && <p role="alert" className="w-full text-[13px] font-semibold text-spend">{error}</p>}
    </>
  );
}
