'use client';

import { forwardRef } from 'react';
import { cn } from '@/lib/utils';

type ButtonVariant = 'solid' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT: Record<ButtonVariant, string> = {
  // 주 버튼 — 검정 알약. 한 화면에 하나만 두는 게 원칙이다(여러 개면 어느 게 주인지 흐려진다).
  solid: 'bg-accent text-accent-ink shadow-level-1 pointer-fine:hover:opacity-90 active:opacity-85',
  /*
    보조 버튼 — 테두리 대신 연회색 알약. 흰 카드 위에서 테두리 버튼은 카드 경계와 겹쳐
    선이 두 겹으로 보였다. 이름은 호출부를 건드리지 않으려고 그대로 둔다.
  */
  outline:
    'bg-accent-soft text-ink pointer-fine:hover:bg-hairline active:bg-hairline',
  ghost:
    'bg-transparent text-ink-muted pointer-fine:hover:bg-surface-alt pointer-fine:hover:text-ink',
  // 되돌릴 수 없는 동작 전용. 눌러도 되는 버튼처럼 보이면 안 되므로 채워서 쓴다.
  danger: 'bg-danger text-danger-ink pointer-fine:hover:opacity-90 active:opacity-80',
};

// 모바일 우선 — 터치 타깃을 Apple HIG 최소치(44pt)에 가깝게 두고, sm 이상에서만 조밀하게 줄인다.
// 모양은 전부 알약이다 — 크기만 다르다. 모서리를 크기마다 다르게 주던 걸 걷었다.
const SIZE: Record<ButtonSize, string> = {
  sm: 'h-10 px-4 text-[13px] sm:h-8 sm:px-3.5',
  md: 'h-12 px-5 text-[15px] sm:h-10 sm:text-[14px]',
  lg: 'h-13 px-6 text-[16px] font-semibold sm:h-12 sm:text-[15px]',
};

export const Button = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }
>(function Button({ className, variant = 'solid', size = 'md', ...props }, ref) {
  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full font-medium no-select',
        // 눌림은 빠르게(140ms) — 손가락이 닿은 순간 대답해야 눌렸다고 믿는다
        'transition-[opacity,background-color,color,transform] duration-150 ease-out active:scale-[0.97]',
        'disabled:opacity-40 disabled:pointer-events-none disabled:active:scale-100',
        VARIANT[variant],
        SIZE[size],
        className
      )}
      {...props}
    />
  );
});

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return (
      <input
        ref={ref}
        className={cn(
          /*
            테두리 없는 연회색 칸. 포커스되면 흰 면으로 떠오른다 — 지금 어디에 적고 있는지가
            색으로 보인다. 흰 카드 위에서 테두리 칸은 카드 경계와 선이 겹쳤다.
          */
          'h-12 w-full rounded-2xl border border-transparent bg-canvas-soft px-4 text-[16px] text-ink sm:h-10 sm:px-3.5 sm:text-[14px]',
          'placeholder:text-ink-faint outline-none transition-[background-color,border-color,box-shadow] duration-150',
          'focus:bg-surface',
          /*
            ring-inset — 안쪽으로 그린다. 바깥으로 그리면(기본값) 카드처럼 여백이 좁은
            컨테이너 안에서 포커스 링이 부모 테두리 밖으로 삐져나와 화면이 넘치는 것처럼 보인다.
          */
          'focus:ring-2 focus:ring-inset focus:ring-accent/10 focus:border-hairline-strong',
          className
        )}
        {...props}
      />
    );
  }
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'w-full resize-none rounded-2xl border border-transparent bg-canvas-soft px-3.5 py-2.5 text-[14px] text-ink',
        'placeholder:text-ink-faint outline-none transition-[background-color,border-color,box-shadow] duration-150',
        'focus:bg-surface',
        'focus:ring-2 focus:ring-inset focus:ring-accent/10 focus:border-hairline-strong',
        className
      )}
      {...props}
    />
  );
});

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      // 테두리 없이 그림자로 뜬다 — 바닥(--canvas)이 카드보다 한 톤 어두워서 가능해졌다
      className={cn('rounded-3xl bg-surface shadow-level-1', className)}
      {...props}
    />
  );
}

export function Badge({
  className,
  tone = 'neutral',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent';
}) {
  const tones = {
    neutral: 'bg-canvas-soft text-ink-muted',
    success: 'bg-success-soft text-success',
    warning: 'bg-warning-soft text-warning',
    danger: 'bg-danger-soft text-danger',
    accent: 'bg-accent text-accent-ink',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
        tones[tone],
        className
      )}
      {...props}
    />
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-2xl border border-dashed border-hairline-strong px-4 py-8 text-center">
      <p className="text-[14px] text-ink-muted">{title}</p>
      {hint && <p className="text-caption text-ink-faint">{hint}</p>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block size-4 animate-spin rounded-full border-2 border-hairline-strong border-t-transparent',
        className
      )}
    />
  );
}
