import { redirect } from 'next/navigation';

/**
 * 달력은 없앴다(2026-12-18, 투두에 집중). 북마크·홈 화면 바로가기가 404를 보지 않게
 * 옛 주소는 보드로 보낸다.
 */
export default function CalendarPage() {
  redirect('/board');
}
