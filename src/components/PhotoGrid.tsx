import Link from "next/link";

/** 이벤트 사진 미리보기 (보기·수정 화면 공통). 누르면 크게 보기 */
export function PhotoGrid({ photos }: { photos: { id: string }[] }) {
  return (
    <ul className="grid grid-cols-3 gap-2">
      {photos.map((p) => (
        <li key={p.id}>
          <Link href={`/photos/${p.id}`} className="block aspect-square overflow-hidden rounded-xl bg-card ring-1 ring-line">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/photos/${p.id}?size=thumb`} alt="" loading="lazy" className="h-full w-full object-cover" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
