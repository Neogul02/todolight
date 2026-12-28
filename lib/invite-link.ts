import 'server-only';
import { cache } from 'react';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

/** 참여하기 전에 보여 주는 조직 한 장 — 코드를 가진 사람에게만 나간다 */
export interface InvitePreview {
  org_name: string;
  org_image_url: string | null;
  /** 아이콘 색을 정하는 데 쓴다(OrgIcon) */
  org_id: string;
  member_count: number;
  /** 링크를 만든 사람. 탈퇴했으면 null */
  inviter_name: string | null;
  /** 보는 사람이 이미 이 조직의 멤버인가 — 로그인 전이면 false */
  already_member: boolean;
}

/**
 * 살아 있는 코드의 조직을 읽는다. 없는 코드·끝난 코드·새로 바뀐 코드는 똑같이 null이다 —
 * 셋을 구분해 주면 코드를 추측하는 사람에게 힌트가 된다.
 *
 * `/join/<code>`는 로그인 전에도 열려서 여기에는 `requireAuth()`가 없다. **그래서 서버 액션이
 * 아니라 여기 둔다**(액션은 공개 POST다). 제목(generateMetadata)과 본문이 한 번만 읽게 cache로 묶는다.
 */
export const readInvitePreview = cache(
  async (code: string, viewerId: string | null): Promise<InvitePreview | null> => {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('org_invite_links')
      .select(
        'org_id, organizations!inner (name, image_url, org_members (count)), profiles!org_invite_links_created_by_fkey (display_name, deleted_at)'
      )
      .eq('code', code)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;

    const row = data as unknown as {
      org_id: string;
      organizations: { name: string; image_url: string | null; org_members: { count: number }[] };
      profiles: { display_name: string; deleted_at: string | null } | null;
    };
    let alreadyMember = false;
    if (viewerId) {
      const { data: mine } = await admin
        .from('org_members')
        .select('id')
        .eq('org_id', row.org_id)
        .eq('user_id', viewerId)
        .maybeSingle();
      alreadyMember = !!mine;
    }
    return {
      org_id: row.org_id,
      org_name: row.organizations.name,
      org_image_url: row.organizations.image_url,
      member_count: row.organizations.org_members?.[0]?.count ?? 1,
      inviter_name: row.profiles && !row.profiles.deleted_at ? row.profiles.display_name : null,
      already_member: alreadyMember,
    };
  }
);
