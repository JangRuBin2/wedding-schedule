"use client";
import { useState, type ReactNode } from "react";
import { KINDS, type Kind } from "@/lib/meta";

/** 작성 화면 맨 위의 종류 고르기(이벤트·할 일·결제). 종류마다 폼이 따로라 고른 것만 저장됨. 바꿔도 적던 내용은 남아 있음 */
export function KindSwitch({ initial, sections }: { initial: Kind; sections: Record<Kind, ReactNode> }) {
  const [kind, setKind] = useState<Kind>(initial);
  return (
    <>
      <fieldset className="card space-y-1.5">
        <legend className="sr-only">종류</legend>
        <p className="label mb-1.5" aria-hidden>종류</p>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(KINDS) as Kind[]).map((k) => {
            const on = kind === k;
            return (
              <label
                key={k}
                className="relative cursor-pointer rounded-xl border py-2.5 text-center text-[14px] font-bold"
                style={{
                  borderColor: KINDS[k].color,
                  color: on ? "#fff" : KINDS[k].color,
                  background: on ? KINDS[k].color : "transparent",
                }}
              >
                <input type="radio" name="kind" value={k} checked={on} onChange={() => setKind(k)} className="sr-only" />
                {KINDS[k].label}
              </label>
            );
          })}
        </div>
      </fieldset>
      {(Object.keys(sections) as Kind[]).map((k) => (
        <div key={k} hidden={kind !== k}>
          {sections[k]}
        </div>
      ))}
    </>
  );
}
