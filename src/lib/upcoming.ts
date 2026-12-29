import { daysUntil } from "./dates";

/** 홈 '곧 할 일'과 캘린더에 같이 쓰는 일정 한 줄 */
export type ScheduleItem = {
  kind: "event" | "task" | "due";
  id: string;
  title: string;
  /** 어느 이벤트의 것인지 (할 일·결제). 이벤트에 연결하지 않은 결제는 null·빈 글자 */
  eventId: string | null;
  eventTitle: string;
  category: string;
  date: Date;
  done: boolean;
  /** 이벤트만 */
  startTime?: string | null;
  endTime?: string | null;
  place?: string | null;
  /** 결제만 */
  amount?: number | null;
};

type EventRow = {
  id: string;
  title: string;
  category: string;
  date: Date | null;
  done: boolean;
  startTime?: string | null;
  endTime?: string | null;
  place?: string | null;
  tasks: { id: string; content: string; date: Date | null; done: boolean }[];
  /** 이벤트에 연결된 결제·지출 (paid = 냈어요) */
  expenses: { id: string; title: string; date: Date; paid: boolean; amount?: number | null }[];
};

type LoosePayment = EventRow["expenses"][number] & { category: string };

/** 이벤트·할 일·결제 중 날짜가 있는 것을 한 줄씩. loose = 이벤트에 연결하지 않은 결제 */
export function scheduleItems(events: EventRow[], loose: LoosePayment[] = []): ScheduleItem[] {
  const linked = events.flatMap((e): ScheduleItem[] => {
    const base = { eventId: e.id, eventTitle: e.title, category: e.category };
    return [
      ...(e.date
        ? [{ ...base, kind: "event" as const, id: e.id, title: e.title, date: e.date, done: e.done, startTime: e.startTime, endTime: e.endTime, place: e.place }]
        : []),
      ...e.tasks.filter((t) => t.date).map((t) => ({ ...base, kind: "task" as const, id: t.id, title: t.content, date: t.date!, done: t.done })),
      ...e.expenses.map((d) => ({ ...base, kind: "due" as const, id: d.id, title: d.title, date: d.date, done: d.paid, amount: d.amount })),
    ];
  });
  return [
    ...linked,
    ...loose.map((d) => ({ kind: "due" as const, id: d.id, title: d.title, eventId: null, eventTitle: "", category: d.category, date: d.date, done: d.paid, amount: d.amount })),
  ];
}

/**
 * 곧 할 일: 안 끝난 것 중 밀린 것(지난 날짜) 먼저, 그다음 오늘부터 within일 안. 같은 날이면 이벤트 → 할 일 → 결제
 */
export function upcoming(items: ScheduleItem[], now = new Date(), within = 30) {
  const order = { event: 0, task: 1, due: 2 } as const;
  return items
    .filter((i) => !i.done)
    .map((i) => ({ ...i, days: daysUntil(i.date, now) }))
    .filter((i) => i.days <= within)
    .sort((a, b) => a.days - b.days || order[a.kind] - order[b.kind]);
}
