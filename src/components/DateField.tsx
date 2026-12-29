"use client";
import { useState } from "react";
import { Toggle } from "./TimeFields";

/** 이벤트 날짜 + '날짜 미정'. 미정을 켜면 날짜 칸이 흐려지고, 날짜를 고르면 미정이 저절로 꺼짐 (시간 칸과 같은 방식) */
export function DateField({ date, undated: initial = false }: { date?: string; undated?: boolean }) {
  const [undated, setUndated] = useState(initial);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor="date" className="label">날짜</label>
        <Toggle name="undated" label="날짜 미정" checked={undated} onChange={setUndated} />
      </div>
      <input
        id="date"
        name="date"
        type="date"
        defaultValue={date}
        onChange={(e) => e.target.value && setUndated(false)}
        className={`input ${undated ? "opacity-50" : ""}`}
      />
    </div>
  );
}
