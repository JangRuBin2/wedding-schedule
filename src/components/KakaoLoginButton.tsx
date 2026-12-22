/** 카카오 로그인 버튼. 가이드: #FEE500 배경, 검정 85% 글씨, 말풍선 심볼. next 는 로그인 뒤 갈 곳 */
export function KakaoLoginButton({ next }: { next?: string }) {
  return (
    <a
      href={`/api/auth/kakao/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}
      className="flex w-full items-center justify-center gap-2 rounded-[12px] bg-[#FEE500] py-3.5 text-[15px] font-semibold text-black/85"
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
        <path fill="#000" d="M12 3C6.48 3 2 6.58 2 11c0 2.83 1.84 5.31 4.6 6.72l-.94 3.44c-.08.3.26.55.53.38l4.12-2.72c.55.07 1.11.11 1.69.11 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
      </svg>
      카카오 로그인
    </a>
  );
}
