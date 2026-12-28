'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { useIsClient } from '@/hooks/useIsClient';
import { cn } from '@/lib/utils';

/**
 * 프로필 사진 크게 보기(iOS `PhotoViewer`). 어디를 눌러도, Esc로도 닫힌다.
 * BottomSheet처럼 body로 포털한다 — transform이 걸린 조상 안에서는 `fixed`가 그 조상 기준이 된다.
 */
export function PhotoViewer({
  open,
  onClose,
  url,
  name,
}: {
  open: boolean;
  onClose: () => void;
  url: string;
  name: string;
}) {
  const t = useTranslations('photo');
  const closeRef = useRef<HTMLButtonElement | null>(null);
  // 부르는 쪽은 onClose를 매번 새로 만든다 — 의존성에 넣으면 다시 그려질 때마다 포커스가 오간다
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const restoreTo = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCloseRef.current();
      // 누를 것이 닫기 하나뿐이다 — Tab이 뒤에 가려진 화면으로 새지 않게 붙잡는다
      if (e.key === 'Tab') e.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      restoreTo?.focus?.({ preventScroll: true });
    };
  }, [open]);

  const isClient = useIsClient();
  if (!isClient) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={name}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          // 포털이어도 React 이벤트는 컴포넌트 트리를 타고 올라간다 — 뒤의 줄·카드가 눌리지 않게 막는다
          onClick={e => {
            e.stopPropagation();
            onClose();
          }}
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-5 bg-black/80 px-6 pt-safe pb-safe"
        >
          <motion.div
            initial={{ scale: 0.86 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0.92 }}
            transition={{ type: 'spring', damping: 32, stiffness: 420 }}
            className="aspect-square w-[min(100%,380px,70dvh)] overflow-hidden rounded-[32px]"
          >
            {/* next/image를 쓰지 않는 이유는 Avatar와 같다 */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={name} draggable={false} className="size-full object-cover" />
          </motion.div>
          {/* 바탕이 테마와 무관하게 늘 어둡다 — 글자도 늘 흰색이다 */}
          <p className="max-w-full truncate text-[17px] font-bold text-white">{name}</p>
          <button
            ref={closeRef}
            type="button"
            className="h-12 rounded-full bg-white/15 px-6 text-[15px] font-medium text-white transition-transform active:scale-[0.97]"
          >
            {t('close')}
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/**
 * 아바타 위에 겹쳐 놓는 투명한 버튼 — 누르면 사진이 크게 뜬다. 부모가 `relative`여야 한다.
 * 사진이 없으면 아무것도 그리지 않는다: 첫 글자는 키워 봐야 볼 것이 없고, 밑의 줄이 그대로 눌려야 한다.
 */
export function PhotoZoomButton({
  url,
  name,
  className,
}: {
  url?: string | null;
  name: string;
  className?: string;
}) {
  const t = useTranslations('photo');
  const [open, setOpen] = useState(false);
  if (!url) return null;

  return (
    <>
      <button
        type="button"
        aria-label={t('viewOf', { name })}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn('absolute rounded-full', className)}
      />
      <PhotoViewer open={open} onClose={() => setOpen(false)} url={url} name={name} />
    </>
  );
}
