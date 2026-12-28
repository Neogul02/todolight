import { expect, test } from 'vitest';
import { CENTERED, MAX_ZOOM, clampView, pan, sourceSquare, zoom } from './photo-crop';

// iOS PhotoCropTests와 같은 경우
const wide = { width: 400, height: 200 };

test('처음에는 예전처럼 가운데 정사각형', () => {
  expect(sourceSquare(wide, CENTERED)).toEqual({ x: 100, y: 0, side: 200 });
});

test('아무리 밀어도 동그라미 안이 비지 않는다', () => {
  expect(pan(wide, CENTERED, 9, 9)).toEqual({ scale: 1, x: 0.5, y: 0 });
  expect(sourceSquare(wide, pan(wide, CENTERED, 9, 9))).toEqual({ x: 0, y: 0, side: 200 });
  expect(sourceSquare(wide, pan(wide, CENTERED, -9, 0)).x).toBe(200);
});

test('배율은 1에서 최대까지', () => {
  expect(zoom(wide, CENTERED, 0.2).scale).toBe(1);
  expect(zoom(wide, CENTERED, 99).scale).toBe(MAX_ZOOM);
});

test('손가락 밑의 점은 키워도 제자리', () => {
  const view = zoom(wide, CENTERED, 2, { x: 0.25, y: 0.25 });
  expect(view).toEqual({ scale: 2, x: -0.25, y: -0.25 });
  // 원본에서 (0.25, 0.25) 자리였던 (250, 150)이 그대로 (0.25, 0.25)에 있다
  const s = sourceSquare(wide, view);
  expect([s.x + s.side * 0.75, s.y + s.side * 0.75]).toEqual([250, 150]);
});

test('줄이면 벗어난 만큼 도로 끌어온다', () => {
  const corner = clampView(wide, { scale: 4, x: 9, y: 9 });
  expect(zoom(wide, corner, 1)).toEqual({ scale: 1, x: 0.5, y: 0 });
});
