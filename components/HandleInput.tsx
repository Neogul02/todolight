'use client';

import { forwardRef } from 'react';
import { Input } from '@/components/ui';

/**
 * `@` 머리를 붙인 아이디 칸(가입 화면 · 「아이디 정하기」 · 내 설정). 치는 동안 대문자는 소문자로,
 * 쓸 수 없는 글자는 버린다 — 저장할 때 틀렸다고 알리는 것보다 애초에 못 치게 하는 쪽이 빠르다
 * (iOS `Handle.sanitizeTyping`).
 */
export const HandleInput = forwardRef<
  HTMLInputElement,
  { value: string; onChange: (v: string) => void } & Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'value' | 'onChange'
  >
>(function HandleInput({ value, onChange, ...rest }, ref) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[16px] text-ink-muted sm:left-3.5 sm:text-[14px]">@</span>
      <Input
        {...rest}
        ref={ref}
        value={value}
        onChange={e => onChange(sanitizeHandleTyping(e.target.value))}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="username"
        maxLength={20}
        className="pl-8 sm:pl-7.5"
      />
    </div>
  );
});

export function sanitizeHandleTyping(input: string): string {
  return input
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 20);
}
