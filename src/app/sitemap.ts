import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** 로그인 없이 볼 수 있는 화면만 */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/privacy", "/terms"].map((path) => ({ url: `${SITE_URL}${path}` }));
}
