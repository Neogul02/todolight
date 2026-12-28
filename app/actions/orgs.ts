'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { FREE_ORG_LIMIT, FREE_ORG_SEATS, canJoinAnotherOrg, isPro, orgSeatsUsed } from '@/lib/pro';
import { notify, orgMemberIds } from '@/lib/push';
import { requireAuth, wrap } from './_base';
import { assertMembers, requireManager, requireMembership } from '@/lib/guards';
import { isOwnStorageUrl } from '@/lib/storage-url';
import { inviteLabel, looksLikeEmail, normalizeHandle } from '@/lib/handle';
import { type ActionT, getActionT } from '@/lib/server-i18n';
import type { ApiResponse } from '@/types/api';
import type { MemberRole, MemberSummary, OrgInvite, Organization } from '@/types/db';

const orgNameSchema = (t: ActionT) => z.string().trim().min(1, t('orgNameRequired')).max(60);
const emailSchema = (t: ActionT) => z.string().trim().toLowerCase().email(t('invalidEmail'));

/** 내가 속한 조직 목록 */
export async function fetchMyOrgs(): Promise<
  ApiResponse<(Organization & { role: MemberRole; member_count: number })[]>
> {
  return wrap(async () => {
    const user = await requireAuth();
    /*
      멤버 수까지 **한 번에** 읽는다.
      예전엔 조직 목록을 읽고 나서 org_members를 한 번 더 읽어 사람 수를 셌다 — 이건 앱을
      열 때 가장 먼저 도는 조회라(레이아웃이 await한다) 그 왕복이 첫 화면 대기 시간에
      그대로 얹혔다. PostgREST의 집계(`org_members(count)`)로 같은 값을 함께 받아 온다.
    */
    const { data, error } = await getSupabaseAdmin()
      .from('org_members')
      .select(
        'role, organizations!inner (id, name, owner_id, image_url, created_at, org_members (count))'
      )
      .eq('user_id', user.id)
      .order('joined_at', { ascending: true });
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as unknown as {
      role: MemberRole;
      organizations: Organization & { org_members: { count: number }[] };
    }[];

    return rows.map(r => {
      const { org_members, ...org } = r.organizations;
      return {
        ...org,
        role: r.role,
        // 집계는 [{ count: n }] 한 줄로 온다. 내가 멤버라 최소 1이지만 방어적으로 1로 떨어뜨린다.
        member_count: org_members?.[0]?.count ?? 1,
      };
    });
  });
}

/** 조직 생성 — 만든 사람이 곧 방장(owner) */
export async function createOrg(name: string): Promise<ApiResponse<Organization>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const parsed = orgNameSchema(t).parse(name);
    if (!(await canJoinAnotherOrg(user.id))) throw new Error(t('orgLimit', { limit: FREE_ORG_LIMIT }));

    /*
      조직 행과 방장 멤버 행이 **같이 생기거나 같이 안 생긴다.**

      예전에는 둘을 따로 보내고, 두 번째가 실패하면 첫 번째를 지우는 보상 로직을 손으로
      들고 있었다 — 그런데 그 보상 삭제도 실패할 수 있고(서버리스 인스턴스가 그 사이에
      끝나는 것으로 충분하다), 그러면 **아무도 접근할 수 없는 유령 조직**이 남는다.
      supabase-js에는 트랜잭션이 없으므로 두 문장을 함수 하나로 옮겼다.
      왕복도 2회에서 1회로 준다.
    */
    const { data: row, error } = await getSupabaseAdmin()
      .rpc('create_org_with_owner', { p_name: parsed, p_owner: user.id })
      .single<Organization>();
    if (error) throw new Error(error.message);

    // 클라이언트로 가는 모양을 `Organization`에 맞춰 고른다 — RPC는 행 전체를 돌려준다
    const org: Organization = {
      id: row.id,
      name: row.name,
      owner_id: row.owner_id,
      image_url: row.image_url,
      created_at: row.created_at,
    };

    revalidatePath('/board');

    return org;
  });
}

/** 조직 멤버 목록 (보드 컬럼 순서의 원본) */
export async function fetchOrgMembers(orgId: string): Promise<ApiResponse<MemberSummary[]>> {
  return wrap(async () => {
    const user = await requireAuth();

    // 멤버 검사와 조회를 같이 보내되 함께 await한다 — fetchOrgTodos와 같은 패턴.
    // 멤버가 아니면 Promise.all이 그대로 거절되고 읽어 온 건 한 줄도 돌려주지 않는다.
    const [, membersRes] = await Promise.all([
      requireMembership(orgId, user.id),
      getSupabaseAdmin()
        .from('org_members')
        .select(
          'user_id, role, joined_at, profiles!inner (display_name, avatar_color, avatar_url, email)'
        )
        .eq('org_id', orgId)
        .order('joined_at', { ascending: true }),
    ]);
    const { data, error } = membersRes;
    if (error) throw new Error(error.message);

    return (
      (data ?? []) as unknown as {
        user_id: string;
        role: MemberRole;
        profiles: {
          display_name: string;
          avatar_color: string | null;
          avatar_url: string | null;
          email: string | null;
        };
      }[]
    ).map(r => ({
      user_id: r.user_id,
      role: r.role,
      display_name: r.profiles.display_name,
      avatar_color: r.profiles.avatar_color,
      avatar_url: r.profiles.avatar_url,
      email: r.profiles.email,
    }));
  });
}

/**
 * 보드에서 나 다음에 나올 팀원 순서를 정한다(개인 취향, 조직 전체에 영향 없음).
 * profiles.member_order는 `{ [orgId]: string[] }` 모양이라 다른 조직 값을 건드리지 않도록
 * 먼저 읽어서 머지한다.
 */
export async function updateMemberOrder(
  orgId: string,
  orderedUserIds: string[]
): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    // 호출자가 멤버인지 확인하는 것과, 넘어온 id가 전부 실제 이 조직 멤버인지(다른 조직
    // 사람 id가 섞여 fetchOrgMembers와 어긋나지 않도록) 확인하는 것은 서로 결과를 기다릴
    // 이유가 없다 — 함께 보낸다.
    await Promise.all([requireMembership(orgId, user.id), assertMembers(orgId, orderedUserIds)]);

    const db = getSupabaseAdmin();
    const { data: profile, error: readError } = await db
      .from('profiles')
      .select('member_order')
      .eq('id', user.id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);

    const current = (profile?.member_order ?? {}) as Record<string, string[]>;
    const { error } = await db
      .from('profiles')
      .update({ member_order: { ...current, [orgId]: orderedUserIds } })
      .eq('id', user.id);
    if (error) throw new Error(error.message);

    return null;
  });
}

/** 방장이 이메일로 팀원 초대 */
/**
 * 초대장에 붙는 한 가지 사실: **이 이메일로 가입한 계정이 있는가.**
 *
 * 이 앱은 초대 메일을 보내지 않는다 — `org_invites` 행만 만들고, 초대받은 사람이 앱을 열
 * 때 메뉴에 뜬다. 이미 쓰고 있는 사람이면 곧 보게 되지만, **아직 가입도 안 한 사람이면
 * 영영 모른다.** 초대한 쪽에서 따로 알려 줘야 하는데, 그걸 알려 줄 근거가 화면에 없었다.
 *
 * `inviteMember`는 "이미 멤버인가"를 보려고 `profiles`를 이미 읽고 있었다 — 같은 조회에서
 * 나오는 이 사실을 버리지 않고 화면까지 들고 간다.
 */
export type OrgInviteView = OrgInvite & { registered: boolean };

export async function inviteMember(
  orgId: string,
  /** 이메일 또는 `@아이디`(앞의 @는 없어도 된다) */
  target: string
): Promise<ApiResponse<OrgInviteView>> {
  return wrap(async () => {
    const user = await requireAuth();
    await requireManager(orgId, user.id);
    const t = await getActionT();
    const admin = getSupabaseAdmin();

    /*
      받는 사람을 정한다. 이메일이면 그 주소로 가입한 계정이 있는지 보고(있으면 invitee_id도 채운다),
      아이디면 그 아이디의 계정이 **반드시** 있어야 한다 — 아이디는 가입한 사람만 갖는다.
      아이디는 정확히 일치할 때만 찾는다(부분 검색 없음 — 사람 목록을 훑는 길이 되지 않게).
    */
    let email: string | null = null;
    let invitee: { id: string; handle: string | null } | null = null;
    if (looksLikeEmail(target)) {
      email = emailSchema(t).parse(target);
      if (email === user.email?.toLowerCase()) throw new Error(t('cannotInviteSelf'));
      const { data } = await admin
        .from('profiles')
        .select('id, handle')
        .eq('email', email)
        .is('deleted_at', null)
        .maybeSingle();
      invitee = data;
    } else {
      const handle = normalizeHandle(target);
      if (!handle) throw new Error(t('handleInvalid'));
      const { data } = await admin
        .from('profiles')
        .select('id, handle')
        .eq('handle', handle)
        .is('deleted_at', null)
        .maybeSingle();
      if (!data) throw new Error(t('handleNotFound'));
      invitee = data;
    }
    if (invitee?.id === user.id) throw new Error(t('cannotInviteSelf'));

    if (invitee) {
      const { data: already } = await admin
        .from('org_members')
        .select('id')
        .eq('org_id', orgId)
        .eq('user_id', invitee.id)
        .maybeSingle();
      if (already) throw new Error(t('alreadyMember'));
    }

    // 무료 조직은 FREE_ORG_SEATS명까지 — 방장이 Pro면 제한이 없다
    const { data: org } = await admin
      .from('organizations')
      .select('owner_id')
      .eq('id', orgId)
      .single();
    // Pro 확인과 자리 세기는 서로 기다릴 이유가 없다 — 한 왕복으로
    const [ownerPro, seatsUsed] = org
      ? await Promise.all([isPro(org.owner_id), orgSeatsUsed(orgId)])
      : [true, 0];
    if (org && !ownerPro && seatsUsed >= FREE_ORG_SEATS) {
      throw new Error(
        t(org.owner_id === user.id ? 'seatLimitOwner' : 'seatLimit', { limit: FREE_ORG_SEATS })
      );
    }

    const { data, error } = await admin
      .from('org_invites')
      .insert({
        org_id: orgId,
        email,
        invitee_id: invitee?.id ?? null,
        invited_by: user.id,
        status: 'pending',
      })
      .select('id, org_id, email, invitee_id, invited_by, status, created_at, responded_at')
      .single();
    if (error) {
      // 같은 이메일 또는 같은 사람에게 대기 중인 초대가 이미 있다(부분 유니크 인덱스 둘)
      if (error.code === '23505') throw new Error(t('inviteAlreadySent'));
      throw new Error(error.message);
    }

    // 이미 가입한 사람이면 앱으로 바로 알린다(아직 안 했으면 받을 기기가 없다)
    if (invitee) {
      const to = invitee.id;
      after(() => notify({ kind: 'invited', to: [to], actorId: user.id, orgId }));
    }

    // 위에서 이미 읽은 값이다 — 이 사실 하나가 "따로 알려 줘야 하나"를 가른다
    return {
      ...(data as OrgInvite),
      email: inviteLabel(data.email, invitee?.handle),
      registered: !!invitee,
    };
  });
}

/** 조직의 대기 중 초대 목록 (방장 화면) */
export async function fetchOrgInvites(orgId: string): Promise<ApiResponse<OrgInviteView[]>> {
  return wrap(async () => {
    const user = await requireAuth();
    await requireMembership(orgId, user.id);

    const { data, error } = await getSupabaseAdmin()
      .from('org_invites')
      .select('id, org_id, email, invitee_id, invited_by, status, created_at, responded_at')
      .eq('org_id', orgId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    const invites = (data ?? []) as (Omit<OrgInvite, 'email'> & { email: string | null })[];
    if (invites.length === 0) return [];

    /*
      가입 여부를 한 번에 확인한다. 초대장마다 조회하면 대기 중인 초대 수만큼 왕복이 는다.

      **이건 계정 존재 여부를 알려 주는 것이다.** 초대장의 이메일은 방장이 직접 적어 넣은
      주소이고 이 조회는 그 주소들에만 답하므로, 임의의 이메일을 넣어 가입 여부를 캐내는
      용도로는 쓸 수 없다.
      탈퇴한 사람의 프로필은 email이 null이라 여기 걸리지 않는다 — 계정이 없는 게 맞다.

      아이디 초대는 받는 사람이 정해져 있으니 늘 가입한 사람이다 — 화면에 적을 아이디만 읽는다.
    */
    const emails = invites.map(i => i.email).filter((e): e is string => !!e);
    const inviteeIds = invites.map(i => i.invitee_id).filter((v): v is string => !!v);
    const [{ data: byEmail }, { data: byId }] = await Promise.all([
      emails.length
        ? getSupabaseAdmin().from('profiles').select('email').in('email', emails)
        : Promise.resolve({ data: [] as { email: string | null }[] }),
      inviteeIds.length
        ? getSupabaseAdmin().from('profiles').select('id, handle').in('id', inviteeIds)
        : Promise.resolve({ data: [] as { id: string; handle: string | null }[] }),
    ]);

    const registered = new Set((byEmail ?? []).map(p => (p.email ?? '').toLowerCase()));
    const handles = new Map((byId ?? []).map(p => [p.id, p.handle]));
    return invites.map(i => ({
      ...i,
      email: inviteLabel(i.email, i.invitee_id ? handles.get(i.invitee_id) : null),
      registered: !!i.invitee_id || (!!i.email && registered.has(i.email.toLowerCase())),
    }));
  });
}

const MY_INVITE_COLUMNS =
  'id, org_id, email, invitee_id, invited_by, status, created_at, responded_at, organizations!inner (name), profiles!org_invites_invited_by_fkey (display_name)';

type MyInviteRow = Omit<OrgInvite, 'email'> & {
  email: string | null;
  organizations: { name: string };
  profiles: { display_name: string } | null;
};

/** 나에게 온 초대 목록 (수락 대기) — 내 이메일로 온 것과 내 아이디로 온 것 */
export async function fetchMyInvites(): Promise<ApiResponse<OrgInvite[]>> {
  return wrap(async () => {
    const user = await requireAuth();
    const admin = getSupabaseAdmin();

    // `.or()`로 합치지 않는다 — 이메일이 PostgREST 필터 문법(쉼표·괄호)과 섞이면 쿼리가 깨진다
    const [byId, byEmail, me] = await Promise.all([
      admin
        .from('org_invites')
        .select(MY_INVITE_COLUMNS)
        .eq('invitee_id', user.id)
        .eq('status', 'pending'),
      user.email
        ? admin
            .from('org_invites')
            .select(MY_INVITE_COLUMNS)
            .eq('email', user.email.toLowerCase())
            .eq('status', 'pending')
        : Promise.resolve({ data: [], error: null }),
      admin.from('profiles').select('handle').eq('id', user.id).maybeSingle(),
    ]);
    if (byId.error) throw new Error(byId.error.message);
    if (byEmail.error) throw new Error(byEmail.error.message);

    const rows = new Map<string, MyInviteRow>();
    for (const r of [...(byId.data ?? []), ...(byEmail.data ?? [])] as unknown as MyInviteRow[]) {
      rows.set(r.id, r);
    }

    return [...rows.values()]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(r => ({
        id: r.id,
        org_id: r.org_id,
        email: inviteLabel(r.email, me.data?.handle),
        invitee_id: r.invitee_id,
        invited_by: r.invited_by,
        status: r.status,
        created_at: r.created_at,
        responded_at: r.responded_at,
        org_name: r.organizations?.name,
        inviter_name: r.profiles?.display_name,
      }));
  });
}

/** 초대 수락 / 거절 */
export async function respondToInvite(
  inviteId: string,
  accept: boolean
): Promise<ApiResponse<{ orgId: string | null }>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();

    const { data: invite, error } = await getSupabaseAdmin()
      .from('org_invites')
      .select('id, org_id, email, invitee_id, status')
      .eq('id', inviteId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!invite) throw new Error(t('inviteNotFound'));
    if (invite.status !== 'pending') throw new Error(t('inviteAlreadyHandled'));
    // 나를 가리킨 초대(아이디 초대 · 가입자에게 간 이메일 초대)이거나, 내 이메일로 온 초대
    const mine =
      invite.invitee_id === user.id ||
      (!!invite.email && !!user.email && invite.email.toLowerCase() === user.email.toLowerCase());
    if (!mine) throw new Error(t('inviteNotYours'));

    if (!accept) {
      await getSupabaseAdmin()
        .from('org_invites')
        .update({ status: 'declined', responded_at: new Date().toISOString() })
        .eq('id', inviteId);
      return { orgId: null };
    }

    // 무료는 조직 FREE_ORG_LIMIT개까지 — 초대는 거절하지 않고 남겨 둔다(Pro로 올리거나 다른 데서 나오면 받을 수 있게)
    if (!(await canJoinAnotherOrg(user.id))) throw new Error(t('orgLimit', { limit: FREE_ORG_LIMIT }));

    const { error: joinError } = await getSupabaseAdmin()
      .from('org_members')
      .insert({ org_id: invite.org_id, user_id: user.id, role: 'member' });
    // 23505 = 이미 멤버 — 초대만 정리하고 정상 처리한다.
    if (joinError && joinError.code !== '23505') throw new Error(joinError.message);

    await getSupabaseAdmin()
      .from('org_invites')
      .update({ status: 'accepted', responded_at: new Date().toISOString() })
      .eq('id', inviteId);

    if (!joinError) {
      after(async () =>
        notify({
          kind: 'memberJoined',
          to: await orgMemberIds(invite.org_id, true),
          actorId: user.id,
          orgId: invite.org_id,
        })
      );
    }

    revalidatePath('/board');
    return { orgId: invite.org_id };
  });
}

/** 초대 취소 (방장) */
export async function revokeInvite(inviteId: string): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const { data: invite } = await getSupabaseAdmin()
      .from('org_invites')
      .select('org_id')
      .eq('id', inviteId)
      .maybeSingle();
    if (!invite) throw new Error(t('inviteNotFound'));
    await requireManager(invite.org_id, user.id);

    await getSupabaseAdmin()
      .from('org_invites')
      .update({ status: 'revoked', responded_at: new Date().toISOString() })
      .eq('id', inviteId);
    return null;
  });
}

/** 멤버 내보내기 / 스스로 나가기 */
export async function removeMember(orgId: string, userId: string): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const myRole = await requireMembership(orgId, user.id);

    const isSelf = userId === user.id;
    if (!isSelf && myRole !== 'owner' && myRole !== 'admin') throw new Error(t('managerOnly'));

    const { data: target } = await getSupabaseAdmin()
      .from('org_members')
      .select('role')
      .eq('org_id', orgId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!target) throw new Error(t('memberNotFound'));
    if (target.role === 'owner') throw new Error(t('cannotRemoveOwner'));

    // 내보낸 사람이 갖고 있던 초대 링크로 되돌아오지 못하게 — 멤버를 빼기 **전에** 끈다
    if (!isSelf) {
      const { error: linkError } = await getSupabaseAdmin()
        .from('org_invite_links')
        .delete()
        .eq('org_id', orgId);
      if (linkError) throw new Error(linkError.message);
    }

    const { error } = await getSupabaseAdmin()
      .from('org_members')
      .delete()
      .eq('org_id', orgId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);

    revalidatePath('/board');
    return null;
  });
}

/** 멤버 역할 변경 (owner 전용) */
export async function updateMemberRole(
  orgId: string,
  userId: string,
  role: 'admin' | 'member'
): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const myRole = await requireMembership(orgId, user.id);
    if (myRole !== 'owner') throw new Error(t('managerOnly'));
    if (userId === user.id) throw new Error(t('cannotChangeOwnRole'));

    const { error } = await getSupabaseAdmin()
      .from('org_members')
      .update({ role })
      .eq('org_id', orgId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return null;
  });
}

/** 조직 아이콘 설정 — 업로드는 클라이언트가 Storage에 직접 하고, 여기서는 URL만 붙인다 */
export async function updateOrgImage(
  orgId: string,
  imageUrl: string | null
): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    await requireManager(orgId, user.id);
    const t = await getActionT();

    if (imageUrl && !isOwnStorageUrl(imageUrl, 'org-images', `${orgId}/`)) {
      throw new Error(t('invalidOrgImageUrl'));
    }

    const { error } = await getSupabaseAdmin()
      .from('organizations')
      .update({ image_url: imageUrl || null })
      .eq('id', orgId);
    if (error) throw new Error(error.message);

    revalidatePath('/board');
    return null;
  });
}

/** 조직 이름 변경 */
export async function renameOrg(orgId: string, name: string): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    await requireManager(orgId, user.id);
    const parsed = orgNameSchema(t).parse(name);

    const { error } = await getSupabaseAdmin()
      .from('organizations')
      .update({ name: parsed })
      .eq('id', orgId);
    if (error) throw new Error(error.message);

    revalidatePath('/board');
    return null;
  });
}

/**
 * RPC가 던지는 예외 코드를 사람이 읽는 문구로 옮긴다.
 *
 * 검사를 SQL 안에서 하는 이유는 **원자성** 때문이다 — TS에서 "내가 방장인가"를 확인하고
 * 그 다음 문장으로 이양을 보내면, 그 사이에 다른 이양·삭제가 끼어들 수 있다.
 * `for update`로 조직 행을 잡은 채 검사하고 갱신해야 그 틈이 없어진다.
 * 대신 에러가 문자열로 올라오므로 여기서 한 번 번역해 준다.
 */
function orgRpcError(message: string, t: ActionT): Error {
  if (message.includes('NOT_OWNER')) return new Error(t('ownerOnly'));
  if (message.includes('ORG_NOT_FOUND')) return new Error(t('orgNotFound'));
  if (message.includes('NOT_A_MEMBER')) return new Error(t('notAMember'));
  if (message.includes('ALREADY_OWNER')) return new Error(t('alreadyOwner'));
  return new Error(message);
}

/**
 * 소유권 이양 — 방장만, 같은 조직의 멤버에게만.
 *
 * 물러난 방장은 **관리자로 남는다.** 팀원으로 떨어뜨리면 방금까지 조직을 운영하던 사람이
 * 초대 한 번 못 보내게 되는데, 그건 이양이 아니라 강등이다.
 *
 * 이게 있어야 조직이 방장을 잃지 않는다. 예전에는 `removeMember`가 방장 제거를 막기만 하고
 * 넘길 방법을 주지 않아서, 방장은 조직에서 나갈 수도 조직을 없앨 수도 없었다 —
 * 계정을 통째로 지우는 것 말고는 벗어날 길이 없는 막다른 길이었다.
 */
export async function transferOrgOwnership(
  orgId: string,
  newOwnerId: string
): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();

    // 소유자 검사는 RPC 안에서 잠금과 함께 다시 한다 — 여기 검사는 멤버가 아닌 사람에게
    // "방장만 할 수 있어요" 대신 "이 조직의 멤버가 아니에요"를 돌려주기 위한 것이다.
    await requireMembership(orgId, user.id);

    const { error } = await getSupabaseAdmin().rpc('transfer_org_ownership', {
      p_org: orgId,
      p_actor: user.id,
      p_new_owner: newOwnerId,
    });
    if (error) throw orgRpcError(error.message, t);
    after(() => notify({ kind: 'owner', to: [newOwnerId], actorId: user.id, orgId }));

    revalidatePath('/board');
    return null;
  });
}

/**
 * 조직 삭제 — 방장만. 할 일·메모·일정·가계부·멤버·초대가 cascade로 함께 사라진다.
 *
 * **이 앱에서 유일하게 소프트 삭제가 아닌 지우기다.** 소프트 삭제는 "확인 없이 바로 누르되
 * 되돌릴 수 있게" 하려는 장치인데, 조직 삭제는 시트에서 조직 이름을 확인시키고 한 단계 더
 * 묻는 동작이라 실수로 눌릴 일이 없다. 반대로 남겨 두면 모든 조회에 "지워진 조직 제외"가
 * 붙고 한 번만 빠뜨려도 지운 조직이 목록에 다시 나타난다.
 */
export async function deleteOrg(orgId: string): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    await requireMembership(orgId, user.id);

    const { error } = await getSupabaseAdmin().rpc('delete_org', {
      p_org: orgId,
      p_actor: user.id,
    });
    if (error) throw orgRpcError(error.message, t);

    revalidatePath('/board');
    return null;
  });
}
