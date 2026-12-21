"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * 옆으로 미는 한 줄. 터치는 브라우저 스크롤 그대로, 마우스는 끌기와 휠로도 넘김
 * (스크롤바를 숨겨서 PC 마우스로는 넘길 방법이 없었음)
 */
export function DragScroll({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let from: { x: number; left: number } | null = null;
    const down = (e: PointerEvent) => {
      dragged.current = false;
      if (e.pointerType === "mouse" && e.button === 0) from = { x: e.clientX, left: el.scrollLeft };
    };
    const move = (e: PointerEvent) => {
      if (!from) return;
      const dx = e.clientX - from.x;
      if (Math.abs(dx) > 4) dragged.current = true;
      if (dragged.current) el.scrollLeft = from.left - dx;
    };
    const up = () => {
      from = null;
    };
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      const before = el.scrollLeft;
      el.scrollLeft += e.deltaY;
      // 끝까지 갔으면 화면이 그대로 위아래로 스크롤되게 둠
      if (el.scrollLeft !== before) e.preventDefault();
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
    };
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      // 끌고 놓은 자리의 칩이 눌리지 않게
      onClickCapture={(e) => {
        if (!dragged.current) return;
        dragged.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}
