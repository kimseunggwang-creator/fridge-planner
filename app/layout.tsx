import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "냉장고 플래너",
  description: "영수증 한 장으로 식단과 가계부를 만들어 주는 AI 웹앱",
  appleWebApp: { capable: true, title: "냉장고 플래너", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover", // 아이폰 노치·홈 바 영역까지 화면을 채움 (safe-area로 여백 처리)
  themeColor: "#f9fafb",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
