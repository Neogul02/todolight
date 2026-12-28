import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { getAuthUser } from '@/app/actions/_base';
import { OrgIcon } from '@/components/OrgIcon';
import { Card } from '@/components/ui';
import { normalizeInviteCode } from '@/lib/invite-code';
import { readInvitePreview } from '@/lib/invite-link';
import { JoinFrame } from '../JoinFrame';
import { JoinButton } from './JoinButton';

/**
 * 초대 링크가 열리는 자리. **로그인 없이 열린다** — 처음 온 사람도 어느 팀이 불렀는지 보고
 * 가입한다. 로그인·가입을 마치면 `next`로 여기 돌아와 「참여하기」를 누른다.
 * 저절로 들어가게 하지 않는다: 링크를 연 것만으로 남의 조직에 들어가면 안 된다.
 */
type Props = { params: Promise<{ code: string }> };

async function load(params: Props['params']) {
  const code = normalizeInviteCode((await params).code);
  const user = await getAuthUser();
  return { code, user, preview: code ? await readInvitePreview(code, user?.id ?? null) : null };
}

/** 메신저 미리보기에 조직 이름이 뜬다. 초대 링크는 검색에 걸리면 안 된다 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { preview } = await load(params);
  const t = await getTranslations('join');
  const title = preview ? t('metaTitle', { org: preview.org_name }) : t('invalidTitle');
  return { title, openGraph: { title }, robots: { index: false, follow: false } };
}

const LINK =
  'flex h-13 w-full items-center justify-center rounded-full text-[16px] font-semibold transition-transform active:scale-[0.97] sm:h-12 sm:text-[15px]';

export default async function JoinPage({ params }: Props) {
  const { code, user, preview } = await load(params);
  const t = await getTranslations('join');

  if (!code || !preview) {
    return (
      <JoinFrame>
        <Card className="w-full max-w-[400px] p-6 text-center sm:p-7">
          <h1 className="text-heading-2 text-ink">{t('invalidTitle')}</h1>
          <p className="mt-2 text-body-sm text-ink-muted">{t('invalidDescription')}</p>
          <Link href="/join" className={`${LINK} mt-6 bg-accent-soft text-ink`}>
            {t('enterCode')}
          </Link>
        </Card>
      </JoinFrame>
    );
  }

  const next = encodeURIComponent(`/join/${code}`);
  return (
    <JoinFrame>
      <Card className="flex w-full max-w-[400px] flex-col items-center p-6 text-center sm:p-7">
        <OrgIcon
          name={preview.org_name}
          imageUrl={preview.org_image_url}
          seed={preview.org_id}
          size="lg"
        />
        <h1 className="mt-3 max-w-full text-heading-2 break-words text-ink">{preview.org_name}</h1>
        <p className="mt-1 text-body-sm text-ink-muted">
          {preview.inviter_name
            ? t('inviterLine', { inviter: preview.inviter_name, count: preview.member_count })
            : t('memberCount', { count: preview.member_count })}
        </p>

        {user ? (
          <JoinButton code={code} alreadyMember={preview.already_member} />
        ) : (
          <div className="mt-6 flex w-full flex-col gap-2">
            <Link
              href={`/login?mode=signup&next=${next}`}
              className={`${LINK} bg-accent text-accent-ink shadow-level-1`}
            >
              {t('signUpToJoin')}
            </Link>
            <Link href={`/login?next=${next}`} className={`${LINK} bg-accent-soft text-ink`}>
              {t('signIn')}
            </Link>
          </div>
        )}
      </Card>
    </JoinFrame>
  );
}
