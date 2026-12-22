import type { Metadata } from "next";
import Link from "next/link";
import { CategoryDot } from "@/components/CategoryDot";
import { KakaoLoginButton } from "@/components/KakaoLoginButton";
import { Logo } from "@/components/Logo";
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "@/lib/site";

export const metadata: Metadata = { title: SITE_TITLE, description: SITE_DESCRIPTION, alternates: { canonical: "/" } };

const FEATURES = [
  { color: "#d98f98", title: "결혼 준비 일정", body: "결혼식 날짜를 넣으면 기본 일정 20개를 추천 날짜로 채워요. 캘린더에서 한눈에 보고 날짜는 자유롭게 바꿔요." },
  { color: "#8fb38a", title: "웨딩 체크리스트", body: "상견례, 웨딩홀, 스드메, 청첩장까지 할 일을 나눠 적고 끝낸 일은 바로 체크해요. 누가 체크했는지도 남아요." },
  { color: "#d4ac7e", title: "결혼 예산 관리", body: "결혼식과 신혼집 예산을 따로 정하고, 계약금과 잔금을 기록하면 지출과 남은 예산을 계산해요." },
  { color: "#86aecf", title: "메모와 사진, 영수증", body: "상담 메모와 드레스 사진, 계약서와 영수증을 일정이나 결제에 붙여 둬요." },
];

const STEPS = ["카카오로 로그인하고 결혼식 날짜를 넣어요", "마이에서 초대 링크를 만들어 상대에게 보내요", "같은 일정과 예산을 함께 보고 고쳐요"];

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "봄날",
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  applicationCategory: "LifestyleApplication",
  operatingSystem: "Web",
  inLanguage: "ko",
  offers: { "@type": "Offer", price: "0", priceCurrency: "KRW" },
};

/** 서비스 소개. 로그인 전에 / 를 열면 보임 (src/proxy.ts 가 주소는 그대로 두고 이 화면을 보여 줌) */
export default function WelcomePage() {
  return (
    <main className="space-y-10 pt-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      <section className="hero flex flex-col items-center gap-6 px-6 py-10 text-center">
        <Logo size={64} />
        <div className="space-y-3">
          <p className="text-[14px] font-semibold text-sub">봄날</p>
          <h1 className="text-[30px] leading-tight font-bold">결혼 준비, 둘이 같이</h1>
          <p className="text-[15px] leading-relaxed text-sub">일정과 체크리스트, 예산과 지출을 한곳에 모아 둘이 함께 관리해요.</p>
        </div>
        <div className="w-full max-w-xs space-y-3">
          <KakaoLoginButton />
          <p className="text-[12px] text-sub">광고 없이 무료로 쓸 수 있어요</p>
        </div>
      </section>

      <section>
        <h2 className="mb-3 px-1 text-[18px] font-bold">봄날에서 할 수 있는 일</h2>
        <ul className="card ledger !py-1">
          {FEATURES.map((f) => (
            <li key={f.title} className="space-y-1.5 py-4">
              <h3 className="flex items-center gap-2 text-[15px] font-semibold">
                <CategoryDot color={f.color} />
                {f.title}
              </h3>
              <p className="text-[14px] leading-relaxed text-sub">{f.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 px-1 text-[18px] font-bold">시작하는 방법</h2>
        <ol className="card list-decimal space-y-2.5 !pl-9 text-[14px] leading-relaxed marker:font-semibold marker:text-save">
          {STEPS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </section>

      <footer className="space-y-2 text-center text-[12px] text-sub">
        <p>
          로그인하면 <Link href="/terms" className="underline underline-offset-2">이용약관</Link>과{" "}
          <Link href="/privacy" className="underline underline-offset-2">개인정보처리방침</Link>에 동의하는 것으로 봐요
        </p>
      </footer>
    </main>
  );
}
