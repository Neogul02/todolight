// UX 점검용 데이터 — 로컬 Supabase에만 넣는다. 여러 번 돌려도 같은 상태로 돌아온다.
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) {
  throw new Error(`로컬 Supabase가 아니라서 멈춰요: ${url}`);
}
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ok = async query => {
  const { data, error } = await query;
  if (error) throw error;
  return data;
};

const PASSWORD = 'ux-check-1234'; // 로컬 전용
const PEOPLE = [
  { key: 'owner', email: 'owner@ux.test', name: '김하늘', handle: 'ux_owner', locale: 'ko' },
  { key: 'mate', email: 'mate@ux.test', name: '이도윤', handle: 'ux_mate', locale: 'ko' },
  { key: 'long', email: 'long@ux.test', name: 'Alexandria Montgomery-Smith', handle: 'ux_long', locale: 'en' },
  // 조직이 없고 초대만 와 있는 사람 — 첫 화면이 다르다
  { key: 'invited', email: 'invited@ux.test', name: '박새봄', handle: 'ux_invited', locale: 'ko' },
];

const { users } = await ok(db.auth.admin.listUsers());
for (const user of users) if (user.email?.endsWith('@ux.test')) {
  await ok(db.from('organizations').delete().eq('owner_id', user.id));
}
for (const user of users) if (user.email?.endsWith('@ux.test')) {
  // auth.users를 지워도 프로필은 묘비로 남는다(CLAUDE.md 「계정 삭제」) — 둘 다 지운다
  await ok(db.auth.admin.deleteUser(user.id));
  await ok(db.from('profiles').delete().eq('id', user.id));
}

const id = {};
for (const p of PEOPLE) {
  const { user } = await ok(
    db.auth.admin.createUser({
      email: p.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: p.name, handle: p.handle, locale: p.locale },
    })
  );
  id[p.key] = user.id;
}

const org = await ok(db.from('organizations').insert({ name: '점검 팀', owner_id: id.owner }).select().single());
await ok(
  db.from('org_members').insert([
    { org_id: org.id, user_id: id.owner, role: 'owner' },
    { org_id: org.id, user_id: id.mate, role: 'member' },
    { org_id: org.id, user_id: id.long, role: 'admin' },
  ])
);
await ok(
  db.from('org_invites').insert({ org_id: org.id, email: 'invited@ux.test', invitee_id: id.invited, invited_by: id.owner })
);

const day = n => new Date(Date.now() + 9 * 3600e3 + n * 86400e3).toISOString().slice(0, 10); // KST
const ago = h => new Date(Date.now() - h * 3600e3).toISOString();
let position = 0;
const todo = (owner, title, more = {}) => ({
  org_id: org.id, owner_id: id[owner], created_by: id[owner], title, status: 'todo', position: ++position,
  due_date: null, handled_by: null, completed_at: null, ...more,
});
const done = (owner, title, hours, by = owner) =>
  todo(owner, title, { status: 'done', handled_by: id[by], completed_at: ago(hours) });

const todos = await ok(
  db.from('todos').insert([
    todo('owner', '주간 회의 자료 만들기', { due_date: day(0) }),
    todo('owner', '지난주에 못 끝낸 정산', { due_date: day(-3) }),
    todo('owner', '아주 긴 제목의 할 일이라서 카드 안에서 두 줄 세 줄로 넘어가는지, 옆 버튼을 밀어내지 않는지 보는 줄이에요', { due_date: day(5) }),
    todo('owner', 'https://example.com/a/very/long/path/without/any/spaces/that/could/overflow/the/card/edge'),
    todo('owner', '디자인 시안 확인', { created_by: id.mate }),
    done('owner', '택배 보내기', 2, 'mate'),
    ...[30, 60, 90, 120].map(h => done('owner', '주간 보고 쓰기', h)),
    todo('mate', '서버 점검', { due_date: day(1) }),
    todo('mate', '고객 문의 답장'),
    done('mate', '배포 노트 정리', 5),
    ...Array.from({ length: 14 }, (_, i) => todo('long', `Prepare onboarding checklist item ${i + 1}`)),
  ]).select()
);
const find = title => todos.find(t => t.title === title).id;
await ok(
  db.from('todo_notes').insert([
    { todo_id: find('주간 회의 자료 만들기'), author_id: id.mate, content: '지난 회의록은 드라이브에 있어요' },
    { todo_id: find('택배 보내기'), author_id: id.mate, content: '편의점에서 보냈어요' },
  ])
);
console.log(`시드 완료 — 사람 ${PEOPLE.length}, 할 일 ${todos.length}`);
