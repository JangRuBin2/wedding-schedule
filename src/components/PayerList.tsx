import { won } from "@/lib/money";
import { NO_PAYER } from "@/lib/payer";

type Row = { name: string; paid: number; planned: number };

/** 결제자마다 낸 돈(진한 색)·낼 돈(연한 색). 막대는 가장 많이 쓴 사람 기준 */
export function PayerList({ rows }: { rows: Row[] }) {
  const max = Math.max(1, ...rows.map((r) => r.paid + r.planned));
  return (
    <section>
      <h2 className="section-title">결제자별</h2>
      <ul className="card ledger !py-1">
        {rows.map((r) => (
          <li key={r.name} className="space-y-2 py-3.5">
            <div className="flex items-baseline gap-2">
              <span className={`min-w-0 flex-1 truncate text-[15px] font-semibold ${r.name === NO_PAYER ? "text-sub" : ""}`}>{r.name}</span>
              <span className="num shrink-0 text-[13px] text-sub">
                지출 <b className="font-semibold text-ink">{won(r.paid)}</b>
                {r.planned > 0 && ` · 예정 ${won(r.planned)}`}
              </span>
            </div>
            <div className="flex h-2 overflow-hidden rounded-full bg-paper">
              <span className="h-full bg-save" style={{ width: `${(r.paid / max) * 100}%` }} />
              <span className="h-full bg-save/40" style={{ width: `${(r.planned / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
