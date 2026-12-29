"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { saveExpenseGroup } from "@/app/actions";
import { PART_LABELS, type ExpensePart as Part } from "@/lib/meta";
import { won } from "@/lib/money";
import { uploadAttachment } from "@/lib/upload-file";
import { AttachmentRow } from "./AttachmentRow";
import { FilePicker, RemoveButton } from "./FilePicker";
import { PayerField } from "./PayerField";
import { SuggestInput } from "./SuggestInput";

/** 항목 이름 추천 (뒤에 결제 이름이 붙음) */
const NEW_SUGGESTIONS = ["드레스", "스튜디오", "헤어 메이크업", "웨딩홀", "플래너", "스냅", "본식 영상", "예물", "신혼여행", "식대", "부케", "청첩장 인쇄", "답례품"];
const toNum = (s: string) => Number(s.replace(/,/g, "")) || 0;
/** 저장할 칸: 금액을 적었거나, 결제 예정인데 날짜를 골랐으면 */
const isActive = (p: Part) => toNum(p.amount) > 0 || (!p.paid && !!p.date);
const groupDigits = (s: string) => s.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const blank = (key: number, label: string, paid: boolean, date = ""): Part => ({ key, label, paid, amount: "", date, memo: "", payer: "", receipts: [] });

/** 수정이면 groupId·title(항목 이름)·parts(그 항목의 결제들), focus 는 연 결제 (저장 뒤 그 화면으로). to 가 있으면 저장 뒤 그 주소로 (홈의 추가 화면) */
type Initial = { groupId?: string; title?: string; date: string; paid?: boolean; parts?: Part[]; focus?: string; to?: string };

/**
 * 결제·지출 항목 작성·수정 (작성 화면). 항목(이름·카테고리·이벤트) 아래 결제 칸(계약금·잔금…)마다 상태·금액·날짜·메모·첨부.
 * 칸을 먼저 저장한 뒤 칸마다 새로 고른 첨부(문서·이미지 5MB 까지)를 하나씩 그대로 나눠 올림.
 * 업로드가 중간에 실패하면 결제는 이미 저장된 상태라 받은 id 로 다시 시도(중복으로 안 생김).
 * 저장된 결제는 ✕ 로 지울 수 있음 (저장할 때 지워짐, 그 전엔 되돌리기). 카테고리·이벤트 칸은 서버에서 그린 걸 받아서 끼움
 */
export function ExpenseForm({ initial, payers, categoryField, eventField }: { initial: Initial; payers: string[]; categoryField: ReactNode; eventField: ReactNode }) {
  const router = useRouter();
  const isNew = !initial.groupId;
  const [groupId, setGroupId] = useState(initial.groupId ?? "");
  const [parts, setParts] = useState<Part[]>(
    () =>
      initial.parts ?? [
        // 결제 예정으로 시작하면 날짜는 비워 둠 (날짜만으로도 저장 대상이 되니까)
        blank(1, "계약금", initial.paid ?? true, initial.paid === false ? "" : initial.date),
        blank(2, "잔금", false),
      ],
  );
  // 지울 저장된 결제 (저장할 때 지움)
  const [deleted, setDeleted] = useState<Part[]>([]);
  // 칸마다 새로 고른 첨부, 지울 저장된 첨부
  const [files, setFiles] = useState<Record<number, File[]>>({});
  const [removed, setRemoved] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const busy = !!status;

  const active = parts.filter(isActive);
  const activeSum = active.reduce((n, p) => n + toNum(p.amount), 0);
  const toSend = parts.filter((p) => p.id || isActive(p));
  const pending = Object.values(files).reduce((n, f) => n + f.length, 0);
  const patch = (key: number, v: Partial<Part>) => setParts((ps) => ps.map((x) => (x.key === key ? { ...x, ...v } : x)));

  const submit = async (form: HTMLFormElement) => {
    setError("");
    try {
      // 적다 만 칸(메모·첨부만 있고 금액·날짜 없음)은 그냥 버려지지 않게 알려 줌
      // (새 기록의 첫 칸에 미리 넣어 둔 오늘 날짜는 적은 걸로 안 침)
      const typedDate = (p: Part) => p.date && !(isNew && p === parts[0] && p.date === initial.date);
      const half = parts.find((p) => !p.id && !isActive(p) && (p.memo.trim() || files[p.key]?.length || p.payer.trim() || typedDate(p)));
      if (half) throw new Error(half.paid ? `${half.label}: 낸 금액을 적어 주세요` : `${half.label}: 금액이나 날짜를 적어 주세요`);
      if (!toSend.length) throw new Error("결제 금액이나 날짜를 하나 이상 적어 주세요");
      setStatus("저장 중…");
      const fd = new FormData(form);
      fd.set("groupId", groupId);
      fd.set("parts", JSON.stringify(toSend.map(({ id, label, paid, amount, date, memo, payer }) => ({ id, label, paid, amount, date, memo, payer }))));
      fd.delete("deleted");
      for (const d of deleted) if (d.id) fd.append("deleted", d.id);
      fd.delete("removeReceipt");
      for (const id of removed) fd.append("removeReceipt", id);
      const r = await saveExpenseGroup(fd);
      if (!r.ok) throw new Error(r.error);
      setGroupId(r.groupId);
      setDeleted([]);
      // 만든 결제의 id 를 칸에 기억 + 지운 첨부는 칸에서 뺌 (첨부 업로드가 실패해 다시 저장해도 또 만들지 않고 고침)
      const idOf = new Map(toSend.map((p, i) => [p.key, r.ids[i]]));
      setParts((ps) =>
        ps.map((p) => ({ ...p, id: idOf.get(p.key) ?? p.id, receipts: p.receipts.filter((x) => !removed.includes(x.id)) })),
      );
      setRemoved([]);
      // 칸마다 첨부를 한 장씩 올리고, 올라간 건 목록에서 빼 둠 (실패하면 남은 것만 다시)
      const queue = toSend.flatMap((p) => (files[p.key] ?? []).map((f) => ({ key: p.key, id: idOf.get(p.key)!, f })));
      for (let i = 0; i < queue.length; i++) {
        const { key, id, f } = queue[i];
        const label = `첨부 올리는 중 ${i + 1}/${queue.length}`;
        setStatus(label);
        await uploadAttachment("budget", id, f, (pct) => setStatus(`${label} · ${pct}%`));
        setFiles((prev) => ({ ...prev, [key]: (prev[key] ?? []).filter((x) => x !== f) }));
      }
      setStatus("완료");
      // 상세 화면은 항목 전체를 보여 줌: 수정이면 연 결제, 새로 적었으면 첫 결제로
      const focus = initial.focus && r.ids.includes(initial.focus) ? initial.focus : r.ids[0];
      router.replace(initial.to ?? `/expenses/${focus}`);
      router.refresh();
    } catch (e) {
      setStatus("");
      setError(e instanceof Error && e.message ? e.message : "저장하지 못했어요. 다시 시도해 주세요");
    }
  };

  return (
    <form
      className="card space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) submit(e.currentTarget);
      }}
    >
      <div className="space-y-1.5">
        <label htmlFor="expense-title" className="label block">항목</label>
        <SuggestInput id="expense-title" name="title" defaultValue={initial.title} suggestions={NEW_SUGGESTIONS} placeholder="예: 헤어 메이크업" required maxLength={60} />
      </div>

      {categoryField}
      {eventField}

      <fieldset className="space-y-2.5">
        <legend className="label mb-1.5 flex w-full items-baseline justify-between">
          <span>결제</span>
          <span className="text-[12px] font-normal text-faint">금액이나 날짜를 적은 것만 저장돼요</span>
        </legend>
        {parts.map((pt, i) => (
          <PartRow
            key={pt.key}
            part={pt}
            payers={payers}
            index={i}
            files={files[pt.key] ?? []}
            removed={removed}
            disabled={busy}
            onChange={(v) => patch(pt.key, v)}
            onFiles={(fs) => setFiles((prev) => ({ ...prev, [pt.key]: fs }))}
            onRemoveReceipt={(id) => setRemoved((r) => [...r, id])}
            onError={setError}
            onRemove={
              parts.length > 1
                ? () => {
                    setParts((ps) => ps.filter((x) => x.key !== pt.key));
                    setFiles((prev) => ({ ...prev, [pt.key]: [] }));
                    if (pt.id) setDeleted((d) => [...d, pt]);
                  }
                : undefined
            }
          />
        ))}
        <button
          type="button"
          onClick={() => setParts((ps) => [...ps, blank(Date.now(), ps.some((p) => p.label === "잔금") ? "중도금" : "잔금", false)])}
          className="w-full rounded-xl border border-dashed border-line py-2.5 text-[13px] font-semibold text-sub"
        >
          + 결제 더하기 (중도금·추가금)
        </button>
        {deleted.length > 0 && (
          <p className="px-1 text-[12px] text-spend">
            저장하면 {deleted.map((d) => d.label).join("·")} 결제가 지워져요 (첨부 포함){" "}
            <button
              type="button"
              onClick={() => {
                setParts((ps) => [...ps, ...deleted]);
                setDeleted([]);
              }}
              className="font-semibold underline underline-offset-2"
            >
              되돌리기
            </button>
          </p>
        )}
        {active.length > 0 && (
          <p className="flex items-baseline justify-between px-1 text-[13px]">
            <span className="text-sub">결제 {active.length}건</span>
            {activeSum > 0 && <span className="num font-semibold">합계 {won(activeSum)}</span>}
          </p>
        )}
      </fieldset>

      {error && <p role="alert" className="text-[13px] font-semibold whitespace-pre-line text-spend">{error}</p>}
      <button type="submit" disabled={busy} aria-busy={busy} className="btn w-full disabled:opacity-60">
        {status || (groupId && pending && isNew ? `남은 첨부 ${pending}개 다시 올리기` : "저장")}
      </button>
    </form>
  );
}

/** 결제 한 건: 이름(계약금·잔금 등)·상태·금액·날짜, 그리고 펼치면 메모·첨부. 값은 위(ExpenseForm)에서 들고 있음 */
function PartRow({
  part,
  payers,
  index,
  files,
  removed,
  disabled,
  onChange,
  onFiles,
  onRemoveReceipt,
  onError,
  onRemove,
}: {
  part: Part;
  payers: string[];
  index: number;
  files: File[];
  removed: string[];
  disabled: boolean;
  onChange: (v: Partial<Part>) => void;
  onFiles: (fs: File[]) => void;
  onRemoveReceipt: (id: string) => void;
  onError: (msg: string) => void;
  onRemove?: () => void;
}) {
  const n = toNum(part.amount);
  const on = isActive(part);
  const id = (k: string) => (index === 0 ? `expense-${k}` : `expense-${k}-${index + 1}`);
  const kept = part.receipts.filter((r) => !removed.includes(r.id));
  const [open, setOpen] = useState(!!part.memo || part.receipts.length > 0);
  const extras = kept.length + files.length;
  return (
    <div className={`space-y-2.5 rounded-xl border p-3 ${on || part.id ? "border-save" : "border-line"}`}>
      <div className="flex items-center gap-2">
        <select
          value={part.label}
          onChange={(e) => onChange({ label: e.target.value })}
          aria-label={`${index + 1}번째 결제 이름`}
          className="select !py-1 text-[14px] font-bold"
        >
          {PART_LABELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <div className="ml-auto flex gap-0.5 rounded-lg bg-paper p-0.5">
          {[
            { v: true, label: "완료" },
            { v: false, label: "예정" },
          ].map((o) => (
            <button
              type="button"
              key={o.label}
              onClick={() => onChange({ paid: o.v })}
              aria-pressed={part.paid === o.v}
              aria-label={`${part.label} 결제 ${o.label}`}
              className={`rounded-md px-2.5 py-1 text-[12px] font-semibold ${part.paid === o.v ? "bg-save-soft text-ink" : "text-sub"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
        {onRemove && (
          <button type="button" onClick={onRemove} disabled={disabled} aria-label={`${part.label} 결제 지우기`} className="px-1 text-[14px] text-faint">
            ✕
          </button>
        )}
      </div>
      <span className="relative block">
        <input
          id={id("amount")}
          value={part.amount}
          onChange={(e) => onChange({ amount: groupDigits(e.target.value) })}
          placeholder={part.paid ? "낸 금액" : "낼 금액 (모르면 비워 두기)"}
          aria-label={`${part.label} 금액`}
          inputMode="numeric"
          autoComplete="off"
          required={part.paid && (on || !!part.id)}
          className="input num pr-9 text-right"
        />
        <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[14px] text-sub">원</span>
      </span>
      {n >= 10_000 && <p className="num -mt-1 px-1 text-right text-[12px] text-sub">{won(n)}</p>}
      <label className="flex items-center gap-2">
        <span className="w-14 shrink-0 text-[13px] text-sub">{part.paid ? "결제일" : "낼 날"}</span>
        <input id={id("date")} type="date" value={part.date} onChange={(e) => onChange({ date: e.target.value })} required={on || !!part.id} className="input" />
      </label>
      <PayerField label={part.label} value={part.payer} options={payers} onChange={(payer) => onChange({ payer })} />

      {open ? (
        <div className="space-y-2.5 border-t border-line pt-2.5">
          <textarea
            id={id("memo")}
            value={part.memo}
            onChange={(e) => onChange({ memo: e.target.value })}
            aria-label={`${part.label} 메모`}
            rows={2}
            maxLength={1000}
            placeholder="메모 (예: 카드 3개월 할부, 현금영수증 신청)"
            className="input resize-none text-[14px]"
          />
          <FilePicker
            label={part.label}
            files={files}
            disabled={disabled}
            onFiles={onFiles}
            onError={onError}
            keptCount={kept.length}
            kept={kept.map((r) => {
              const name = r.name ?? `${part.label} 증빙`;
              return (
                <AttachmentRow key={r.id} file={r} alt={`${part.label} 증빙`}>
                  <RemoveButton
                    name={name}
                    disabled={disabled}
                    onClick={() => {
                      if (window.confirm(`'${name}' 첨부를 삭제할까요? 저장하면 지워져요`)) onRemoveReceipt(r.id);
                    }}
                  />
                </AttachmentRow>
              );
            })}
          />
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="text-[12px] font-semibold text-sub">
          + 메모·첨부{extras > 0 && ` (${extras})`}
        </button>
      )}
    </div>
  );
}
