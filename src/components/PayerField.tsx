"use client";
import { useState } from "react";
import { MAX_PAYER } from "@/lib/payer";

const CUSTOM = "__custom__";

/** 결제자 고르기: 우리 둘·공동·전에 적은 이름, 없으면 직접 입력 */
export function PayerField({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  const [custom, setCustom] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-[13px] text-sub">결제자</span>
      <select
        value={custom ? CUSTOM : value}
        onChange={(e) => {
          const isCustom = e.target.value === CUSTOM;
          setCustom(isCustom);
          onChange(isCustom ? "" : e.target.value);
        }}
        aria-label={`${label} 결제자`}
        className="select min-w-0 flex-1 !py-2.5"
      >
        <option value="">미지정</option>
        {(value && !custom && !options.includes(value) ? [...options, value] : options).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
        <option value={CUSTOM}>직접 입력</option>
      </select>
      {custom && (
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="예: 부모님" maxLength={MAX_PAYER} autoFocus aria-label={`${label} 결제자 이름`} className="input min-w-0 flex-1" />
      )}
    </div>
  );
}
