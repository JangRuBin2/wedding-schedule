import { redirect } from "next/navigation";

/** 예전 '금액 옮기기' 화면 주소. 지금은 결제 상세에서 카테고리를 바로 바꿈 */
export default function MovedPage() {
  redirect("/budget");
}
