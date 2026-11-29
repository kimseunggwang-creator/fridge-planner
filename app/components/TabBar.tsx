"use client";

export type Tab = "make" | "saved" | "ledger" | "my";

const ICONS: Record<Tab, React.ReactNode> = {
  make: (
    <>
      <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.3-2h5.2l1.3 2h1.6A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z" />
      <circle cx="12" cy="12.5" r="3.2" />
    </>
  ),
  saved: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2.5" />
      <path d="M4 9.5h16M8.5 3v4M15.5 3v4M8 13h3M8 16.5h6" />
    </>
  ),
  ledger: (
    <>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
      <rect x="4" y="8" width="16" height="11" rx="2.5" />
      <path d="M16 13.5h1.5" />
    </>
  ),
  my: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5" />
    </>
  ),
};

const LABEL: Record<Tab, string> = { make: "만들기", saved: "내 식단", ledger: "가계부", my: "내 정보" };

// 아이폰 앱처럼 화면 아래에 고정된 탭 바
export default function TabBar({ tab, onChange, badge }: { tab: Tab; onChange: (t: Tab) => void; badge?: number }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200/70 bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
      aria-label="메뉴"
    >
      <div className="mx-auto grid max-w-md grid-cols-4">
        {(Object.keys(LABEL) as Tab[]).map((t) => {
          const on = t === tab;
          return (
            <button
              key={t}
              onClick={() => onChange(t)}
              className={`tab-btn relative flex flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] ${on ? "font-semibold text-green-700" : "text-gray-400"}`}
              aria-current={on ? "page" : undefined}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                strokeWidth={on ? 2 : 1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                {ICONS[t]}
              </svg>
              {LABEL[t]}
              {t === "saved" && badge ? (
                <span className="absolute left-1/2 top-1 ml-2 min-w-4 rounded-full bg-green-600 px-1 text-[10px] leading-4 text-white">
                  {badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
