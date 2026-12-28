'use server';

import { randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { requireManager } from '@/lib/guards';
import {
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  INVITE_LINK_DAYS,
  normalizeInviteCode,
} from '@/lib/invite-code';
import { type InvitePreview, readInvitePreview } from '@/lib/invite-link';
import { FREE_ORG_LIMIT, FREE_ORG_SEATS } from '@/lib/pro';
import { notify, orgMemberIds } from '@/lib/push';
import { getActionT } from '@/lib/server-i18n';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import type { ApiResponse } from '@/types/api';
import type { OrgInviteLink } from '@/types/db';
import { requireAuth, wrap } from './_base';

async function liveLink(orgId: string): Promise<OrgInviteLink | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('org_invite_links')
    .select('code, expires_at')
    .eq('org_id', orgId)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/** 조직의 살아 있는 초대 링크. 없으면 null. 코드는 초대 권한 그 자체라 방장·관리자만 본다 */
export async function fetchInviteLink(orgId: string): Promise<ApiResponse<OrgInviteLink | null>> {
  return wrap(async () => {
    const user = await requireAuth();
    await requireManager(orgId, user.id);
    return liveLink(orgId);
  });
}

/**
 * 초대 링크 만들기. `renew`면 새 코드로 바꾸고 옛 링크는 그 순간 죽는다.
 * `renew`가 아닌데 이미 있으면 있는 것을 준다 — 다른 관리자가 방금 보낸 링크를 죽이지 않게.
 */
export async function createInviteLink(
  orgId: string,
  renew = false
): Promise<ApiResponse<OrgInviteLink>> {
  return wrap(async () => {
    const user = await requireAuth();
    await requireManager(orgId, user.id);
    if (!renew) {
      const existing = await liveLink(orgId);
      if (existing) return existing;
    }

    const now = Date.now();
    const code = Array.from(
      { length: INVITE_CODE_LENGTH },
      () => INVITE_CODE_ALPHABET[randomInt(INVITE_CODE_ALPHABET.length)]
    ).join('');
    const { data, error } = await getSupabaseAdmin()
      .from('org_invite_links')
      .upsert(
        {
          org_id: orgId,
          code,
          created_by: user.id,
          created_at: new Date(now).toISOString(),
          expires_at: new Date(now + INVITE_LINK_DAYS * 86_400_000).toISOString(),
        },
        { onConflict: 'org_id' }
      )
      .select('code, expires_at')
      .single();
    if (error) throw new Error(error.message);
    return data;
  });
}

/** 초대 링크 끄기 */
export async function revokeInviteLink(orgId: string): Promise<ApiResponse<null>> {
  return wrap(async () => {
    const user = await requireAuth();
    await requireManager(orgId, user.id);
    const { error } = await getSupabaseAdmin().from('org_invite_links').delete().eq('org_id', orgId);
    if (error) throw new Error(error.message);
    return null;
  });
}

/** 참여하기 전에 어느 조직인지 보여 준다(앱용 — 웹은 `/join/<code>` 페이지가 직접 읽는다) */
export async function previewInviteCode(input: string): Promise<ApiResponse<InvitePreview>> {
  return wrap(async () => {
    const user = await requireAuth();
    const code = normalizeInviteCode(String(input ?? ''));
    const preview = code ? await readInvitePreview(code, user.id) : null;
    if (!preview) throw new Error((await getActionT())('inviteLinkInvalid'));
    return preview;
  });
}

/** 코드(또는 링크)로 바로 들어가기. 이미 멤버면 `joined: false`로 그대로 성공한다 */
export async function joinByCode(
  input: string
): Promise<ApiResponse<{ orgId: string; joined: boolean }>> {
  return wrap(async () => {
    const user = await requireAuth();
    const t = await getActionT();
    const code = normalizeInviteCode(String(input ?? ''));
    if (!code) throw new Error(t('inviteLinkInvalid'));

    const { data, error } = await getSupabaseAdmin()
      .rpc('join_org_by_code', {
        p_code: code,
        p_actor: user.id,
        p_seat_limit: FREE_ORG_SEATS,
        p_org_limit: FREE_ORG_LIMIT,
      })
      .single<{ org_id: string; joined: boolean }>();
    if (error) {
      if (error.message.includes('INVITE_LINK_INVALID')) throw new Error(t('inviteLinkInvalid'));
      if (error.message.includes('SEATS_FULL')) throw new Error(t('inviteLinkSeatsFull'));
      if (error.message.includes('ORG_LIMIT')) throw new Error(t('orgLimit', { limit: FREE_ORG_LIMIT }));
      throw new Error(error.message);
    }

    const orgId = data.org_id;
    if (data.joined) {
      after(async () =>
        notify({ kind: 'memberJoined', to: await orgMemberIds(orgId, true), actorId: user.id, orgId })
      );
    }
    revalidatePath('/board');
    return { orgId, joined: data.joined };
  });
}
