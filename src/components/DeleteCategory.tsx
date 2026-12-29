"use client";
import { useRef } from "react";
import { deleteCategory } from "@/app/actions";
import { SubmitButton } from "./SubmitButton";

/** 카테고리 삭제 + 확인 창. 같이 지워지는 것(lines)을 하나씩 보여 주고, 확인해야 지움 */
export function DeleteCategory({ id, name, lines }: { id: string; name: string; lines: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <div className="text-center">
      <button type="button" onClick={() => dialog.current?.showModal()} className="btn-ghost !text-spend">
        이 카테고리 삭제
      </button>
      <dialog ref={dialog} aria-labelledby="delete-category" className="card m-auto w-[calc(100%-40px)] max-w-sm space-y-4 text-left text-ink backdrop:bg-black/45">
        <h2 id="delete-category" className="text-[17px] font-bold break-words">&apos;{name}&apos; 카테고리를 삭제할까요?</h2>
        {lines.length > 0 ? (
          <div className="space-y-2 text-[14px]">
            <p className="font-semibold text-spend">연결된 내용도 함께 삭제돼요</p>
            <ul className="list-disc space-y-1 pl-5">
              {lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <p className="text-[13px] text-sub">되돌릴 수 없어요. 남길 내용은 먼저 다른 카테고리로 옮겨 주세요</p>
          </div>
        ) : (
          <p className="text-[14px] text-sub">연결된 이벤트·결제·예산이 없어요</p>
        )}
        <form action={deleteCategory.bind(null, id)} className="flex gap-2">
          <button type="button" autoFocus onClick={() => dialog.current?.close()} className="flex-1 rounded-[14px] border border-line py-2.5 text-[14px] text-sub">
            취소
          </button>
          <SubmitButton base="btn-ghost" pendingText="삭제 중…" className="flex-1 !bg-spend-soft !py-2.5 !text-spend">
            {lines.length > 0 ? "모두 삭제" : "삭제"}
          </SubmitButton>
        </form>
      </dialog>
    </div>
  );
}
