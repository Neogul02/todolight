'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { deleteMyAccount, updateMyProfile } from '@/app/actions/profile';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import { clearBoardCache } from '@/lib/board-cache';
import { clearOutbox } from '@/lib/outbox';
import { BottomSheet } from '@/components/BottomSheet';
import { applyTheme } from '@/app/providers';
import { applyLocale } from '@/lib/locale-client';
import { THEMES } from '@/lib/themes';
import { CONTACT_EMAIL } from '@/lib/legal';
import { LOCALES, type Locale } from '@/lib/locales';
import { removeAvatar, uploadAvatar, uploadErrorMessage } from '@/lib/image-upload';
import { Avatar } from '@/components/Avatar';
import { EditablePhoto } from '@/components/EditablePhoto';
import { PhotoCropper, type PhotoSquare } from '@/components/PhotoCropper';
import { Button, Card, Input } from '@/components/ui';
import { HandleInput } from '@/components/HandleInput';
import { normalizeHandle } from '@/lib/handle';
import { showMsg } from '@/lib/toast';
import { cn } from '@/lib/utils';
import type { Profile } from '@/types/db';
import { patchMyIdentity } from '@/lib/my-identity-cache';
import { useApp } from '../OrgContext';
import { useIsClient } from '@/hooks/useIsClient';

/** 이름을 한 글자 칠 때마다 서버를 부르지 않도록 기다리는 시간 */
const NAME_SAVE_DELAY_MS = 700;

/**
 * 내 설정.
 *
 * **저장 버튼을 두지 않는다.** 테마와 언어는 고르는 순간 화면이 이미 바뀌고 사진은 고르는
 * 즉시 올라가는데, 그 상태에서 저장 버튼만 남겨 두면 "어떤 건 눌러야 남고 어떤 건 안 눌러도
 * 남는지"를 화면이 설명하지 못한다. 전부 고르는 즉시 저장한다.
 * 이름만 예외로, 입력이 멈춘 뒤에 보낸다.
 */
export default function MeClient() {
  const { profile } = useApp();
  /*
    아래 폼은 칸마다 프로필 값을 **처음 한 번만** 읽어 state로 든다. 그런데 이 브라우저에 보드 캐시가
    있으면 서버는 프로필 없이 셸부터 보낸다((app)/layout.tsx) — 그대로 그리면 /me를 바로 열거나
    새로고침했을 때 이름·아이디가 빈칸이고 테마·알림은 기본값으로 굳었다. 값이 온 뒤에 폼을 띄운다.
  */
  return profile ? <MeForm profile={profile} /> : <MeSkeleton />;
}

/** 폼과 같은 폭·자리의 빈 카드 */
function MeSkeleton() {
  const t = useTranslations('me');
  return (
    <main
      aria-busy="true"
      className="mx-auto flex w-full max-w-[560px] flex-col gap-4 px-4 py-5 pb-safe sm:py-6"
    >
      <h1 className="text-heading-2 text-ink">{t('title')}</h1>
      {['h-[329px]', 'h-[151px]', 'h-[128px]'].map(height => (
        <Card key={height} className={cn('p-6', height)}>
          <span className="block h-5 w-20 rounded-md bg-canvas-soft animate-pulse-soft" />
          <span className="mt-4 block h-12 rounded-2xl bg-canvas-soft animate-pulse-soft" />
        </Card>
      ))}
    </main>
  );
}

function MeForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations('me');
  const tCommon = useTranslations('common');
  const tPhoto = useTranslations('photo');
  const tToast = useTranslations('toast');
  const { email, userId } = useApp();

  const [name, setName] = useState(profile.display_name ?? '');
  const [handle, setHandle] = useState(profile.handle ?? '');
  const [theme, setTheme] = useState(profile.theme ?? 'system');
  const [locale, setLocale] = useState<Locale>((profile.locale as Locale) ?? 'ko');
  const [showDone, setShowDone] = useState(profile.show_done ?? true);
  // 앱 푸시 묶음 — 알림은 iOS 앱으로 오지만, 켜고 끄는 건 어느 기기에서든 같은 값이다
  const [notifyMy, setNotifyMy] = useState(profile.notify_my_todos ?? true);
  const [notifyOrg, setNotifyOrg] = useState(profile.notify_org ?? true);
  const [notifyTeam, setNotifyTeam] = useState(profile.notify_team_todos ?? false);
  const [photo, setPhoto] = useState<string | null>(profile.avatar_url ?? null);
  const [uploading, setUploading] = useState(false);
  /** 동그라미에 맞추는 중인 사진의 blob 주소 */
  const [cropSrc, setCropSrc] = useState<string | null>(null);

  /*
    계정 삭제. 되돌릴 수 없는 유일한 동작이라 빨간 버튼 하나로 끝내지 않고, 무슨 일이
    벌어지는지 적은 시트를 한 단계 더 둔다(멤버 내보내기와 같은 패턴).
  */
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  /*
    언어·테마를 바꾸는 순간 화면 전체가 한꺼번에 다시 칠해진다 — 글자가 한 줄씩 바뀌어 가는
    중간 상태가 보이면 깨진 것처럼 읽힌다. 그 순간을 흐린 판으로 짧게 덮는다.
    최소 시간(flash)과 서버 새로 그리기(refreshing) 중 늦게 끝나는 쪽까지 덮는다.
  */
  const [flash, setFlash] = useState(false);
  const flashTimer = useRef<number | undefined>(undefined);
  const [refreshing, startRefresh] = useTransition();
  const pulse = useCallback(() => {
    setFlash(true);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(false), SWITCH_BLUR_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);
  const refresh = useCallback(() => startRefresh(() => router.refresh()), [router]);
  const isClient = useIsClient();

  /**
   * 한 항목만 서버로 보낸다.
   * 실패하면 되돌리는 건 호출한 쪽 몫이다 — 무엇을 어떤 값으로 되돌릴지는 여기서 알 수 없다.
   */
  const save = useCallback(
    async (patch: Parameters<typeof updateMyProfile>[0], onFail?: () => void) => {
      const res = await updateMyProfile(patch);
      if (!res.success) {
        showMsg(res.error, 'error');
        onFail?.();
        return false;
      }
      // 셸(탭바의 달력·가계부 버튼, 아바타 등)은 ['my-profile'] 캐시를 본다. router.refresh()는
      // 서버 프롭만 바꾸고 그 프롭은 initialData라 캐시에 안 들어간다 — 캐시를 직접 새로 읽힌다
      queryClient.invalidateQueries({ queryKey: ['my-profile'] });
      return true;
    },
    [queryClient]
  );

  /*
    이름은 매 글자마다 보내면 서버를 두들기고, 포커스를 잃을 때만 보내면 폼이 없는 화면이라
    "언제 저장됐지"가 불안하다 — 입력이 멎으면 조용히 보낸다.
    첫 렌더에서는 보내지 않는다(바뀐 게 없다).
  */
  const savedName = useRef(profile.display_name ?? '');
  useEffect(() => {
    const next = name.trim();
    if (!next || next === savedName.current) return;
    const timer = setTimeout(async () => {
      const before = savedName.current;
      savedName.current = next;
      const ok = await save({ displayName: next }, () => {
        savedName.current = before;
        setName(before);
      });
      if (ok) {
        patchMyIdentity(queryClient, userId, { display_name: next });
        router.refresh();
      }
    }, NAME_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [name, router, save, queryClient, userId]);

  /*
    @아이디도 이름과 같이 입력이 멎으면 보낸다. 형식이 맞을 때만 보내고(틀린 동안은 아래 안내만),
    누가 이미 쓰고 있으면 토스트로 알리고 저장된 값으로 되돌린다. 비울 수는 없다 —
    아이디로 받은 초대가 갈 곳을 잃는다.
  */
  const savedHandle = useRef(profile.handle ?? '');
  useEffect(() => {
    const next = normalizeHandle(handle);
    if (!next || next === savedHandle.current) return;
    const timer = setTimeout(async () => {
      const before = savedHandle.current;
      savedHandle.current = next;
      await save({ handle: next }, () => {
        savedHandle.current = before;
        setHandle(before);
      });
    }, NAME_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [handle, save]);

  function pickTheme(key: string) {
    const before = theme;
    if (key === before) return;
    pulse();
    setTheme(key);
    applyTheme(key);
    save({ theme: key }, () => {
      setTheme(before);
      applyTheme(before);
    });
  }

  function pickLocale(next: Locale) {
    const before = locale;
    if (next === before) return;
    pulse();
    setLocale(next);
    applyLocale(next);
    refresh();
    save({ locale: next }, () => {
      setLocale(before);
      applyLocale(before);
      refresh();
    });
  }

  function toggleShowDone() {
    const next = !showDone;
    setShowDone(next);
    save({ showDone: next }, () => setShowDone(!next));
  }

  function toggleNotify(
    value: boolean,
    set: (v: boolean) => void,
    key: 'notifyMyTodos' | 'notifyOrg' | 'notifyTeamTodos'
  ) {
    const next = !value;
    set(next);
    save({ [key]: next }, () => set(!next));
  }

  // 고르면 동그라미에 맞추는 창이 뜨고, 거기서 「완료」를 누르는 순간 올라간다. 저장 버튼은 따로 없다.
  function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploading) return;
    if (!file.type.startsWith('image/')) {
      showMsg(tToast('imageOnly'), 'error');
      return;
    }
    setCropSrc(URL.createObjectURL(file));
  }

  function closeCropper() {
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);
  }

  async function savePhoto(image: HTMLImageElement, square: PhotoSquare) {
    if (uploading) return;
    setUploading(true);
    closeCropper();
    try {
      const url = await uploadAvatar(userId, image, square);
      const res = await updateMyProfile({ avatarUrl: url });
      if (!res.success) throw new Error(res.error);
      setPhoto(url);
      patchMyIdentity(queryClient, userId, { avatar_url: url });
      showMsg(tToast('photoChanged'), 'success');
      router.refresh();
    } catch (err) {
      showMsg(uploadErrorMessage(err, tToast), 'error');
    } finally {
      setUploading(false);
    }
  }

  async function clearPhoto() {
    if (uploading) return;
    setUploading(true);
    try {
      await removeAvatar(userId);
      const res = await updateMyProfile({ avatarUrl: null });
      if (!res.success) throw new Error(res.error);
      setPhoto(null);
      patchMyIdentity(queryClient, userId, { avatar_url: null });
      showMsg(tToast('photoRemoved'), 'success');
      router.refresh();
    } catch (err) {
      showMsg(uploadErrorMessage(err, tToast), 'error');
    } finally {
      setUploading(false);
    }
  }

  /*
    삭제가 끝나면 세션은 이미 서버에서 없어졌지만 **쿠키는 이 브라우저에 그대로 남아 있다.**
    지우지 않으면 다음 요청이 죽은 세션으로 나가서, proxy.ts가 튕겨내기 전까지 화면이
    로그인된 것처럼 보인다. signOut()으로 쿠키를 걷어내고 랜딩으로 보낸다.
  */
  async function runDelete() {
    setDeleting(true);
    const res = await deleteMyAccount();
    if (!res.success) {
      showMsg(res.error, 'error');
      setDeleting(false);
      return;
    }
    clearBoardCache();
    clearOutbox();
    await createSupabaseBrowserClient().auth.signOut();
    showMsg(tToast('accountDeleted'), 'success');
    router.replace('/');
    router.refresh();
  }

  return (
    <main className="mx-auto flex w-full max-w-[560px] flex-col gap-4 px-4 py-5 pb-safe sm:py-6">
      <h1 className="text-heading-2 text-ink">{t('title')}</h1>

      <Card className="p-6">
        {/* 사진을 누르면 고르기·지우기(EditablePhoto). 이름은 아래 칸이 보여 준다 — 옆에 또 적지 않는다 */}
        <div className="flex items-center gap-4">
          <EditablePhoto
            hasPhoto={!!photo}
            uploading={uploading}
            onPick={pickPhoto}
            onRemove={clearPhoto}
            label={tPhoto('changeProfile')}
            viewUrl={photo}
            viewName={name || t('you')}
          >
            <Avatar
              name={name || t('you')}
              color={profile.avatar_color}
              imageUrl={photo}
              seed={userId}
              size="lg"
              className="size-16 text-[22px]"
            />
          </EditablePhoto>
          <PhotoCropper
            src={cropSrc}
            onCancel={closeCropper}
            onError={() => {
              closeCropper();
              showMsg(tToast('imageProcessFailed'), 'error');
            }}
            onDone={savePhoto}
          />
          <p className="min-w-0 truncate text-caption text-ink-muted">{email}</p>
        </div>

        <label className="mt-4 flex flex-col gap-1.5">
          <span className="text-caption font-medium text-ink-secondary">{t('nameLabel')}</span>
          <Input
            value={name}
            onChange={e => setName(e.target.value)}
            enterKeyHint="done"
            maxLength={30}
          />
        </label>

        <label className="mt-3 flex flex-col gap-1.5">
          <span className="text-caption font-medium text-ink-secondary">{t('handleLabel')}</span>
          <HandleInput value={handle} onChange={setHandle} placeholder={t('handleEmpty')} enterKeyHint="done" />
          <span className="text-caption text-ink-muted">{t('handleHint')}</span>
        </label>

        {/*
          아바타 색은 고르게 하지 않는다. 계정 id에서 결정적으로 배정돼 팀원끼리 잘 겹치지 않고,
          고를 수 있게 해 봐야 설정 화면만 길어진다. 사진을 올리면 그게 우선이다.
        */}
      </Card>

      <Card className="p-6">
        <h2 className="text-title text-ink">{t('theme.title')}</h2>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {THEMES.map(themeDef => (
            <button
              key={themeDef.key}
              type="button"
              onClick={() => pickTheme(themeDef.key)}
              aria-pressed={theme === themeDef.key}
              className={cn(
                /*
                  고른 표시는 accent 테두리로 준다. surface-alt만으로는 어두운 테마에서
                  카드 배경과 거의 같은 색이라 무엇을 골랐는지 보이지 않았다.
                */
                'flex flex-col gap-2 rounded-2xl border p-2.5 text-left transition-colors',
                theme === themeDef.key
                  ? 'border-accent bg-accent-soft'
                  : 'border-hairline active:bg-surface-alt'
              )}
            >
              <span className="flex gap-1">
                {themeDef.swatch.map(c => (
                  <span
                    key={c}
                    className="size-4 rounded-full border border-black/10"
                    style={{ background: c }}
                  />
                ))}
              </span>
              <span className="block truncate text-[13px] font-medium text-ink">
                {t(`theme.names.${themeDef.key}`)}
              </span>
            </button>
          ))}
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="text-title text-ink">{t('language.title')}</h2>

        <div className="mt-3 grid grid-cols-4 gap-2">
          {LOCALES.map(l => (
            <button
              key={l}
              type="button"
              onClick={() => pickLocale(l)}
              aria-pressed={locale === l}
              className={cn(
                'rounded-2xl border p-2.5 text-center text-[14px] font-medium text-ink transition-colors',
                locale === l
                  ? 'border-accent bg-accent-soft'
                  : 'border-hairline active:bg-surface-alt'
              )}
            >
              {t(`language.${l}`)}
            </button>
          ))}
        </div>
      </Card>

      {/* 화면에 무엇을 띄울지 — 계정에 저장해서 기기를 옮겨도 같은 화면이 나온다 */}
      <Card className="p-6">
        <h2 className="text-title text-ink">{t('viewTitle')}</h2>
        <div className="mt-3 flex flex-col gap-3">
          <SettingCheckbox checked={showDone} onChange={toggleShowDone} label={t('showDone')} />
        </div>
      </Card>

      {/* 앱 푸시 — 받는 곳은 iOS 앱이고, 여기서는 무엇을 받을지만 고른다 */}
      <Card className="p-6">
        <h2 className="text-title text-ink">{t('notify.title')}</h2>
        <div className="mt-3 flex flex-col gap-3">
          <SettingCheckbox
            checked={notifyMy}
            onChange={() => toggleNotify(notifyMy, setNotifyMy, 'notifyMyTodos')}
            label={t('notify.my')}
          />
          <SettingCheckbox
            checked={notifyOrg}
            onChange={() => toggleNotify(notifyOrg, setNotifyOrg, 'notifyOrg')}
            label={t('notify.org')}
          />
          <SettingCheckbox
            checked={notifyTeam}
            onChange={() => toggleNotify(notifyTeam, setNotifyTeam, 'notifyTeamTodos')}
            label={t('notify.team')}
          />
        </div>
      </Card>

      {/*
        약관·개인정보 처리방침. App Store는 심사 제출에 개인정보 처리방침 URL을 요구하고,
        앱 안에서도 닿을 수 있어야 한다 — 가입 화면에만 두면 이미 쓰고 있는 사람은 다시
        볼 길이 없다. 설정에 두는 게 흔한 자리이기도 하다.
      */}
      <Card className="p-6">
        <h2 className="text-title text-ink">{t('legalTitle')}</h2>
        <div className="mt-3 flex flex-col">
          <LegalLink href="/legal/terms" label={t('terms')} />
          <LegalLink href="/legal/privacy" label={t('privacy')} />
        </div>
      </Card>

      {/*
        문의 — 메일 앱을 바로 연다. 폼을 따로 두면 서버에 메일 발송 수단을 붙여야 하고,
        답장을 받을 주소도 다시 물어야 한다. 메일 앱이면 보낸 사람 주소가 곧 답장 주소다.
        본문 끝에 계정 ID를 미리 적어 둔다 — "제 계정이 이상해요"에 바로 찾아볼 수 있게.
      */}
      <Card className="p-6">
        <h2 className="text-title text-ink">{t('contactTitle')}</h2>
        <div className="mt-3 flex flex-col">
          <MailLink
            href={mailto(t('feedbackSubject'), t('mailFooter', { id: userId }))}
            label={t('sendFeedback')}
          />
          <MailLink
            href={mailto(t('privacySubject'), t('mailFooter', { id: userId }))}
            label={t('privacyInquiry')}
          />
        </div>
        <p className="mt-2 text-caption text-ink-muted">
          {t('contactHint', { email: CONTACT_EMAIL })}
        </p>
      </Card>

      {/*
        계정 삭제 — App Store Review Guideline 5.1.1(v)는 **앱 안에서** 지울 수 있기를
        요구한다(웹으로 링크를 보내는 것도 안 된다).

        맨 아래에 둔다. 위쪽은 매일 만지는 설정이고 이건 평생 한 번 누르거나 안 누르는
        버튼이라, 스크롤해 내려온 사람만 만나면 충분하다.
      */}
      {/* 테두리를 빨갛게 물들이지 않는다 — `cn`은 단순 join이라 Card의 `border-hairline`과
          같이 남고, 둘 중 무엇이 이길지는 스타일시트 순서에 달린 문제가 된다.
          위험하다는 신호는 빨간 버튼이 이미 준다. */}
      {/* 카드도 제목도 두지 않는다 — 제목과 버튼이 같은 말이라 두 번 보인다. 설명은 확인 시트가 한다 */}
      <Button variant="danger" className="w-full" onClick={() => setDeleteOpen(true)}>
        {t('deleteAccount')}
      </Button>

      {/* 소속 조직 목록과 로그아웃은 아바타 메뉴에 있다 — 같은 것을 두 군데 두지 않는다 */}

      {/*
        확인 한 단계. **무슨 일이 벌어지는지 적는다** — "정말 삭제할까요?"만 묻는 창은
        누르는 사람이 이미 알고 있는 것만 되풀이한다. 방장인 조직이 어떻게 되는지,
        팀에 남긴 기록이 어떻게 되는지가 여기서 답해야 할 질문이다.
      */}
      <BottomSheet
        open={deleteOpen}
        onClose={() => !deleting && setDeleteOpen(false)}
        title={t('deleteAccountTitle')}
      >
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-2 rounded-2xl bg-canvas-soft p-4">
            <li className="text-body-sm text-ink">{t('deleteEffectLogin')}</li>
            <li className="text-body-sm text-ink">{t('deleteEffectOwnedOrg')}</li>
            <li className="text-body-sm text-ink">{t('deleteEffectSoloOrg')}</li>
            <li className="text-body-sm text-ink">{t('deleteEffectRecords')}</li>
          </ul>
          <p className="text-caption text-danger">{t('deleteIrreversible')}</p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
            >
              {tCommon('cancel')}
            </Button>
            <Button variant="danger" className="flex-1" onClick={runDelete} disabled={deleting}>
              {deleting ? t('deletingAccount') : t('deleteAccountConfirm')}
            </Button>
          </div>
        </div>
      </BottomSheet>

      {isClient &&
        createPortal(
          <AnimatePresence>
            {(flash || refreshing) && (
              <motion.div
                key="switch-blur"
                aria-hidden
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                // 덮는 동안 누르는 것도 막는다 — 바뀌는 중인 버튼을 또 누르면 값이 엇갈린다
                className="fixed inset-0 z-[100] bg-canvas/40 backdrop-blur-md"
              />
            )}
          </AnimatePresence>,
          document.body
        )}
    </main>
  );
}

/** 언어·테마를 바꿀 때 화면을 흐리게 덮는 최소 시간 */
const SWITCH_BLUR_MS = 350;

function mailto(subject: string, footer: string) {
  const body = `\n\n\n—\n${footer}`;
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function MailLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      className="-mx-2 flex h-11 items-center justify-between rounded-xl px-2 text-[15px] text-ink transition-colors active:bg-canvas-soft"
    >
      {label}
      <span aria-hidden className="text-ink-faint">
        ›
      </span>
    </a>
  );
}

function LegalLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="-mx-2 flex h-11 items-center justify-between rounded-xl px-2 text-[15px] text-ink transition-colors active:bg-canvas-soft"
    >
      {label}
      <span aria-hidden className="text-ink-faint">
        ›
      </span>
    </Link>
  );
}

function SettingCheckbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <label className="-my-1.5 flex cursor-pointer items-center gap-3 py-1.5 transition-transform active:scale-[0.98]">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={label}
        onClick={onChange}
        className={cn(
          'grid size-6 shrink-0 place-items-center rounded-md border transition-colors',
          checked ? 'border-accent bg-accent text-accent-ink' : 'border-hairline-strong bg-surface'
        )}
      >
        {checked && (
          <svg
            viewBox="0 0 12 12"
            className="size-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M2.5 6.2 4.8 8.5 9.5 3.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
      <span className="text-[15px] text-ink">{label}</span>
    </label>
  );
}
