import type { MetadataRoute } from "next";

// "홈 화면에 추가"했을 때 앱처럼 보이게 하는 설정
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "냉장고 플래너",
    short_name: "냉장고플래너",
    description: "영수증 한 장으로 식단과 가계부를",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "ko",
    background_color: "#f9fafb",
    theme_color: "#f9fafb",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
