"use client";

import type { User } from "@/lib/account";
import type { Consent, ReportEntry } from "@/lib/consent";

type Props = {
  user: User;
  consent: Consent;
  planCount: number;
  ledgerCount: number;
  reports: ReportEntry[];
  onToggleHealth: () => void;
  onShowPolicy: () => void;
  onShowAbout: () => void;
  onClearData: () => void;
  onWithdraw: () => void;
  onLogout: () => void;
  onDeleteAccount?: () => void; // 회원가입한 계정만
  deleteEnabled: boolean;
};

function date(ms: number | null) {
  return ms ? new Date(ms).toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" }) : "-";
}

// 내 정보: 계정, 동의 관리, 처리방침, 기록 삭제, 로그아웃
export default function MyPage(p: Props) {
  return (
    <div className="space-y-5">
      <section className="flex items-center gap-4 rounded-3xl bg-white p-5 shadow-sm">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-green-600 text-xl font-bold text-white">
          {p.user.name.slice(0, 1)}
        </div>
        <div className="min-w-0">
          <p className="text-lg font-bold">{p.user.name}</p>
          <p className="truncate text-sm text-gray-500">{p.user.id}</p>
          <p className="mt-0.5 text-xs text-gray-400">{p.user.provider === "supabase" ? "회원" : "등록 계정 (테스트·시연용)"}</p>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 text-center">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-2xl font-bold text-green-700">{p.planCount}</p>
          <p className="text-xs text-gray-500">저장된 식단</p>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="text-2xl font-bold text-green-700">{p.ledgerCount}</p>
          <p className="text-xs text-gray-500">가계부 영수증</p>
        </div>
      </section>

      <Group title="개인정보">
        <Row label="필수 동의" value={`${date(p.consent.agreedAt)} 동의`} />
        <button onClick={p.onToggleHealth} className="flex w-full items-center justify-between px-4 py-3.5 text-left">
          <span>
            [선택] 건강정보(알레르기)
            <span className="block text-xs text-gray-400">
              {p.consent.health ? `${date(p.consent.healthAt)} 동의 · 누르면 철회` : "동의하지 않음 · 누르면 동의"}
            </span>
          </span>
          <Switch on={p.consent.health} />
        </button>
        <RowButton label="개인정보 처리방침" onClick={p.onShowPolicy} />
        <RowButton label="AI 사용 안내" onClick={p.onShowAbout} />
        <Row label="내 신고 내역" value={p.reports.length ? `${p.reports.length}건 (최근: ${p.reports[0].reason})` : "없음"} />
      </Group>

      <Group title="기록">
        <RowButton label="이 기기의 내 기록 모두 삭제" onClick={p.onClearData} danger />
        <RowButton label="동의 철회 후 로그아웃" onClick={p.onWithdraw} danger />
        {p.onDeleteAccount &&
          (p.deleteEnabled ? (
            <RowButton label="회원 탈퇴" onClick={p.onDeleteAccount} danger />
          ) : (
            <Row label="회원 탈퇴" value="서버 설정 필요 (관리자)" />
          ))}
      </Group>

      <button onClick={p.onLogout} className="w-full rounded-2xl bg-white py-4 font-semibold text-gray-700 shadow-sm">
        로그아웃
      </button>
      <p className="text-center text-xs text-gray-400">
        기록은 이 기기에 계정별로 저장돼요. 로그아웃해도 지워지지 않아요.
      </p>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-1 text-xs font-semibold text-gray-500">{title}</h2>
      <div className="divide-y divide-gray-100 overflow-hidden rounded-2xl bg-white text-sm shadow-sm">{children}</div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3.5">
      <span>{label}</span>
      <span className="truncate text-right text-xs text-gray-500">{value}</span>
    </div>
  );
}

function RowButton({ label, onClick, danger }: { label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center justify-between px-4 py-3.5 text-left ${danger ? "text-red-600" : ""}`}>
      {label}
      <span className="text-gray-300">›</span>
    </button>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
    <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-green-600" : "bg-gray-300"}`} aria-hidden>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[1.375rem]" : "left-0.5"}`} />
    </span>
  );
}
