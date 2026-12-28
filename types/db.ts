export type MemberRole = 'owner' | 'admin' | 'member';
export type TodoStatus = 'todo' | 'doing' | 'done';
export type InviteStatus = 'pending' | 'accepted' | 'declined' | 'revoked';

export interface Profile {
  id: string;
  email: string | null;
  /** 겹치지 않는 @아이디(앞의 @ 없이 소문자). 정하지 않았으면 null — 이 값으로 초대를 받는다 */
  handle: string | null;
  display_name: string;
  avatar_color: string | null;
  /** 업로드한 프로필 사진. 없으면 색 아바타로 떨어진다 */
  avatar_url: string | null;
  theme: string;
  /** 'ko' | 'en' — 기기를 옮겨도 같아야 해서 계정에 붙였다. 매 요청의 1차 출처는 쿠키(lib/locales.ts) */
  locale: string;
  /** 보드에 완료한 할 일도 보일지 — 기기를 옮겨도 같아야 해서 계정에 붙였다 */
  show_done: boolean;
  /** 가계부를 쓸지. 끄면 헤더의 가계부 버튼이 사라진다 */
  show_ledger: boolean;
  /** 끄면 탭바에서 달력 칸이 사라진다(가계부와 같은 방식) */
  show_calendar: boolean;
  /** 앱 푸시 묶음 — 내 할 일 소식 · 조직 소식 · 팀원이 올린 할 일(기본 끔) */
  notify_my_todos: boolean;
  notify_org: boolean;
  notify_team_todos: boolean;
  /**
   * 조직별로 정한, 보드 캐러셀·대시보드에서 나 다음에 나올 팀원 순서(나를 뺀 user_id 배열).
   * 기기를 옮겨도 같아야 해서 계정에 붙였다. 정한 적 없는 조직은 키 자체가 없다(이름순으로 떨어진다).
   */
  member_order: Record<string, string[]>;
  created_at: string;
}

export interface Organization {
  id: string;
  name: string;
  owner_id: string;
  /** 조직 아이콘. 없으면 이름 첫 글자 + id에서 뽑은 색으로 그린다 */
  image_url: string | null;
  created_at: string;
}

export interface OrgMember {
  id: string;
  org_id: string;
  user_id: string;
  role: MemberRole;
  joined_at: string;
}

/** 보드 컬럼 하나 = 멤버 한 명 */
export interface MemberSummary {
  user_id: string;
  role: MemberRole;
  display_name: string;
  avatar_color: string | null;
  avatar_url: string | null;
  email: string | null;
}

export interface OrgInvite {
  id: string;
  org_id: string;
  /**
   * 화면에 적을 받는 사람 — 이메일 초대면 이메일, 아이디 초대면 `@아이디`(`inviteLabel`).
   * DB 칸은 비어 있을 수 있지만 옛 iOS가 문자열로 읽으므로 응답에서는 늘 채운다.
   */
  email: string;
  /** 받는 사람 계정. 아이디 초대이거나, 이메일 초대인데 그 주소로 가입한 사람이 있으면 채워진다 */
  invitee_id?: string | null;
  invited_by: string;
  status: InviteStatus;
  created_at: string;
  responded_at: string | null;
  /** 조인해서 채워 넣는 표시용 필드 */
  org_name?: string;
  inviter_name?: string;
}

/** 조직의 초대 링크 — 주소는 `/join/<code>`, 손으로 칠 때는 code만 */
export interface OrgInviteLink {
  code: string;
  expires_at: string;
}

export interface TodoNote {
  id: string;
  todo_id: string;
  author_id: string;
  content: string;
  created_at: string;
  author_name?: string;
  author_color?: string | null;
  author_avatar_url?: string | null;
}

export interface Todo {
  id: string;
  org_id: string;
  /** 이 할 일의 주인 — 보드에서 어느 컬럼에 놓일지 결정한다 */
  owner_id: string;
  title: string;
  status: TodoStatus;
  due_date: string | null;
  position: number;
  created_by: string;
  /**
   * 마지막으로 이 할 일을 넘긴 사람(`giveTodo`). `owner_id`와 다르면 카드에 "OOO이 넘김"이 뜬다 —
   * `created_by`는 처음 만든 사람이라, 부탁받은 걸 다시 넘기면 받는 쪽에 엉뚱한 이름이 뜬다.
   */
  given_by?: string | null;
  /** 남이 대신 처리한 경우 그 사람의 id (본인 처리면 owner_id와 같음) */
  handled_by: string | null;
  /**
   * 남이 대신 끝낸 걸 주인이 확인한 시각. 확인 전에는 주인 컬럼 맨 위에 고정된다(`lib/todo-ack.ts`).
   * 완료가 풀리거나 새로 완료되면 DB 트리거가 null로 되돌린다. 옛 응답에는 없을 수 있다.
   */
  owner_seen_at?: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  /** 소프트 삭제 시각 — 값이 있으면 보드에서 감춘다 */
  deleted_at: string | null;
  notes?: TodoNote[];
  /**
   * 같이하기로 참여한 사람들의 id. notes처럼 todo_participants를 조인해서 채우는
   * 필드라 실제 DB 컬럼은 아니다 — fetchOrgTodos가 채워 주고, 상태 변경류 액션은
   * (notes와 마찬가지로) 굳이 다시 채우지 않는다. 읽을 때는 `?? []`로 방어한다.
   */
  participant_ids?: string[];
}

/**
 * 조직 일정. 할 일과 다른 것이다 —
 * 기간을 갖고, 담당자가 없고, 보드에는 뜨지 않는다(달력 전용).
 */
export interface OrgEvent {
  id: string;
  org_id: string;
  title: string;
  /** 색 키. 실제 값은 lib/event-colors.ts */
  color: string;
  start_date: string;
  /** 하루짜리면 start_date와 같다 */
  end_date: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

/**
 * 가계부 한 줄. 할 일도 일정도 아니다 —
 * "낸 사람"이 있고, 완료 상태가 없고, 보드에 뜨지 않는다.
 */
export interface LedgerEntry {
  id: string;
  org_id: string;
  /** 돈을 낸 사람. 남 대신 적어 줄 수 있어서 created_by와 다를 수 있다 */
  payer_id: string;
  /** 원 단위 정수 */
  amount: number;
  title: string;
  /** 쓴 날 (YYYY-MM-DD, KST 기준). created_at과 다르다 */
  spent_on: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
