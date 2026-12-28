'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { useIsClient } from '@/hooks/useIsClient';
import {
  CENTERED,
  MAX_ZOOM,
  pan,
  sourceSquare,
  zoom,
  type CropView,
  type Size,
} from '@/lib/photo-crop';

export type PhotoSquare = { x: number; y: number; side: number };

/**
 * 프로필 사진 맞추기(iOS `PhotoCropper`) — 고른 사진을 올리기 전에 동그라미 안에서 옮기고 키운다.
 *
 * 예전엔 가운데를 멋대로 잘라 올려서 얼굴이 한쪽에 있는 사진은 쓸 수가 없었다.
 * 끌기 · 두 손가락 · 휠 · 막대 · 방향키가 모두 같은 `lib/photo-crop.ts` 계산을 탄다.
 * BottomSheet를 쓰지 않는다 — 아래로 끌면 닫히는 시트라 사진을 끄는 손과 다툰다.
 */
export function PhotoCropper({
  src,
  onCancel,
  onError,
  onDone,
}: {
  /** 고른 사진의 주소(blob:). null이면 닫힌다 */
  src: string | null;
  onCancel: () => void;
  /** 브라우저가 못 여는 사진(PC 크롬의 HEIC 등) */
  onError: () => void;
  onDone: (image: HTMLImageElement, square: PhotoSquare) => void;
}) {
  const isClient = useIsClient();
  if (!isClient) return null;
  return createPortal(
    <AnimatePresence>
      {src && <Cropper key={src} src={src} onCancel={onCancel} onError={onError} onDone={onDone} />}
    </AnimatePresence>,
    document.body
  );
}

function Cropper({
  src,
  onCancel,
  onError,
  onDone,
}: {
  src: string;
  onCancel: () => void;
  onError: () => void;
  onDone: (image: HTMLImageElement, square: PhotoSquare) => void;
}) {
  const t = useTranslations('photo');
  const tCommon = useTranslations('common');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const circleRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [size, setSize] = useState<Size | null>(null);
  const [view, setView] = useState<CropView>(CENTERED);

  // 부르는 쪽은 onCancel을 매번 새로 만든다 — 의존성에 넣으면 다시 그려질 때마다 포커스가 오간다
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  useEffect(() => {
    const restoreTo = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus({ preventScroll: true });
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancelRef.current();
      if (e.key !== 'Tab') return;
      // Tab이 뒤에 가려진 화면으로 새지 않게 안에서 돌린다
      const items = dialogRef.current?.querySelectorAll<HTMLElement>(
        '[tabindex="0"], input:not(:disabled), button:not(:disabled)'
      );
      if (!items?.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialogRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      restoreTo?.focus?.({ preventScroll: true });
    };
  }, []);

  /** 화면 좌표 → 동그라미 가운데가 0, 지름이 1인 좌표 */
  const toUnit = useCallback((clientX: number, clientY: number) => {
    const r = circleRef.current!.getBoundingClientRect();
    return {
      x: (clientX - r.left - r.width / 2) / r.width,
      y: (clientY - r.top - r.height / 2) / r.width,
    };
  }, []);

  // React의 onWheel은 passive라 preventDefault가 안 먹는다 — 트랙패드로 벌리면 페이지가 통째로 커진다
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !size) return;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const at = toUnit(e.clientX, e.clientY);
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
      setView(v => zoom(size!, v, v.scale * factor, at));
    }
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [size, toUnit]);

  function onPointerMove(e: React.PointerEvent) {
    const before = pointers.current.get(e.pointerId);
    if (!before || !size) return;
    const now = toUnit(e.clientX, e.clientY);
    pointers.current.set(e.pointerId, now);

    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (!other) {
      setView(v => pan(size, v, now.x - before.x, now.y - before.y));
      return;
    }
    // 두 손가락 — 가운데가 움직인 만큼 옮기고, 벌어진 만큼 그 자리에서 키운다
    const mid = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
    const spread = Math.hypot(now.x - other.x, now.y - other.y);
    const spreadBefore = Math.hypot(before.x - other.x, before.y - other.y);
    setView(v => {
      const moved = pan(size, v, (now.x - before.x) / 2, (now.y - before.y) / 2);
      return spreadBefore > 0 ? zoom(size, moved, (moved.scale * spread) / spreadBefore, mid) : moved;
    });
  }

  function release(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
  }

  function onStageKey(e: React.KeyboardEvent) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || !size) return;
    e.preventDefault();
    setView(v => pan(size, v, step[0] * 0.05, step[1] * 0.05));
  }

  const short = size ? Math.min(size.width, size.height) : 1;

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('cropTitle')}
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      // 바탕이 테마와 무관하게 늘 어둡다(PhotoViewer와 같다) — 글자·버튼도 늘 흰색 계열이다
      className="fixed inset-0 z-[60] flex flex-col bg-black pt-safe pb-safe text-white outline-none! no-select [&_:focus-visible]:outline-white!"
    >
      <div className="px-6 pt-5 text-center">
        <h2 className="text-[17px] font-bold">{t('cropTitle')}</h2>
        <p className="mt-1 text-[13px] text-white/70">{t('cropHint')}</p>
      </div>

      <div
        ref={stageRef}
        role="group"
        aria-label={t('cropHint')}
        tabIndex={0}
        onKeyDown={onStageKey}
        onPointerDown={e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          // 셋째 손가락부터는 무시한다
          if (pointers.current.size >= 2) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, toUnit(e.clientX, e.clientY));
        }}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        className="relative my-4 grid min-h-0 [container-type:size] flex-1 cursor-grab touch-none place-items-center overflow-hidden active:cursor-grabbing"
      >
        <div ref={circleRef} className="relative aspect-square w-[min(100cqw-48px,360px,100cqh-8px)]">
          {/* next/image를 쓰지 않는 이유는 Avatar와 같다 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imageRef}
            src={src}
            alt=""
            draggable={false}
            onLoad={e => {
              const { naturalWidth: width, naturalHeight: height } = e.currentTarget;
              if (width && height) setSize({ width, height });
              else onError();
            }}
            onError={onError}
            className="absolute max-w-none -translate-x-1/2 -translate-y-1/2"
            style={{
              visibility: size ? 'visible' : 'hidden',
              left: `${50 + view.x * 100}%`,
              top: `${50 + view.y * 100}%`,
              width: `${((size?.width ?? 1) / short) * view.scale * 100}%`,
              height: `${((size?.height ?? 1) / short) * view.scale * 100}%`,
            }}
          />
          {/* 동그라미 밖은 어둡게만 — 잘려 나갈 부분이 보여야 어디로 옮길지 안다 */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-white shadow-[0_0_0_200vmax_rgb(0_0_0/0.6)]"
          />
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[408px] flex-col gap-4 px-6 pb-6">
        <input
          type="range"
          aria-label={t('cropZoom')}
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={view.scale}
          disabled={!size}
          onChange={e => {
            const next = Number(e.target.value);
            if (size) setView(v => zoom(size, v, next));
          }}
          className="h-11 w-full cursor-pointer accent-white"
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-12 flex-1 rounded-full bg-white/15 text-[15px] font-medium transition-transform active:scale-[0.97]"
          >
            {tCommon('cancel')}
          </button>
          <button
            type="button"
            disabled={!size}
            onClick={() => size && imageRef.current && onDone(imageRef.current, sourceSquare(size, view))}
            className="h-12 flex-1 rounded-full bg-white text-[15px] font-semibold text-black transition-transform active:scale-[0.97] disabled:opacity-40"
          >
            {t('cropDone')}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
