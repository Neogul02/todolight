import { redirect } from 'next/navigation';

/** 가계부도 없앴다 — 옛 주소는 보드로 보낸다(calendar/page.tsx와 같은 이유) */
export default function LedgerPage() {
  redirect('/board');
}
