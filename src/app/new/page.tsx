import { scoped } from "@/lib/tenant";
import { getCategories } from "@/lib/categories";
import { fromYmd } from "@/lib/dates";
import { KINDS, type Kind } from "@/lib/meta";
import { getPayers } from "@/lib/payers";
import { CategoryPicker } from "@/components/CategoryPicker";
import { EventLinkSelect } from "@/components/EventLinkSelect";
import { ExpenseForm } from "@/components/ExpenseForm";
import { EventFields } from "@/components/EventFields";
import { EventSelect } from "@/components/EventSelect";
import { KindSwitch } from "@/components/KindSwitch";
import { SaveForm } from "@/components/SaveForm";
import { WriteHeader } from "@/components/WriteHeader";
import { addTask, createEvent } from "../actions";

export const dynamic = "force-dynamic";

type SP = Promise<{ date?: string | string[]; kind?: string | string[] }>;

/** 추가 (작성 화면): 이벤트·할 일·결제를 여기서 골라 적음. 캘린더에서 고른 날짜를 미리 채우고, 저장하면 그 날짜의 캘린더로.
 * 결제는 결제·지출 기록(/expenses/new)과 같은 칸 */
export default async function NewEntryPage({ searchParams }: { searchParams: SP }) {
  const db = await scoped();
  const sp = await searchParams;
  const date = typeof sp.date === "string" && fromYmd(sp.date) ? sp.date : "";
  const initial: Kind = typeof sp.kind === "string" && sp.kind in KINDS ? (sp.kind as Kind) : "event";
  const back = date ? `/?date=${date}` : "/";
  const [cats, events, payers] = await Promise.all([
    getCategories(),
    db.event.findMany({ orderBy: [{ order: "asc" }], select: { id: true, title: true, category: true, date: true, done: true } }),
    getPayers(db),
  ]);
  const blank = { label: "계약금", paid: false, amount: "", date: "", memo: "", payer: "", receipts: [] };
  const backField = <input type="hidden" name="back" value={back} />;
  return (
    <main className="space-y-6">
      <WriteHeader back={back} backLabel="취소" title="추가" />
      <KindSwitch
        initial={initial}
        sections={{
          event: (
            <SaveForm action={createEvent} photos attach={{ scope: "event", label: "이벤트" }}>
              {backField}
              <EventFields categories={cats} v={{ date }} />
            </SaveForm>
          ),
          task: (
            <SaveForm action={addTask} attach={{ scope: "task", label: "할 일" }}>
              {backField}
              <EventSelect events={events} />
              <label className="block space-y-1.5">
                <span className="label">할 일</span>
                <input name="content" placeholder="예: 촬영용 옷 구매" required maxLength={200} className="input" />
              </label>
              <label className="block space-y-1.5">
                <span className="label">날짜</span>
                <input name="date" type="date" defaultValue={date} className="input" />
              </label>
            </SaveForm>
          ),
          due: (
            <ExpenseForm
              initial={{ date, to: back, parts: [{ ...blank, key: 1, date }, { ...blank, key: 2, label: "잔금" }] }}
              payers={payers}
              categoryField={<CategoryPicker categories={cats} />}
              eventField={<EventLinkSelect events={events} />}
            />
          ),
        }}
      />
    </main>
  );
}
