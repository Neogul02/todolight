/**
 * 프로필 사진 맞추기의 계산. 단위는 **동그라미 지름 = 1**이라 화면 크기와 무관하다.
 * iOS `PhotoCrop`(TodoLightKit)과 같은 규칙이고, 두 테스트가 같은 경우를 지킨다.
 */
export type Size = { width: number; height: number };
/** `scale` 1이면 사진의 짧은 변이 동그라미에 꼭 맞는다. `x`·`y`는 동그라미 가운데에서 사진 가운데까지 */
export type CropView = { scale: number; x: number; y: number };

export const MAX_ZOOM = 4;
export const CENTERED: CropView = { scale: 1, x: 0, y: 0 };

const between = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** 사진이 동그라미를 늘 다 덮게 — 빈 자리가 생기면 그대로 저장된다 */
export function clampView(size: Size, view: CropView): CropView {
  const short = Math.min(size.width, size.height);
  const scale = between(view.scale, 1, MAX_ZOOM);
  const maxX = (scale * (size.width / short) - 1) / 2;
  const maxY = (scale * (size.height / short) - 1) / 2;
  return { scale, x: between(view.x, -maxX, maxX), y: between(view.y, -maxY, maxY) };
}

export function pan(size: Size, view: CropView, dx: number, dy: number): CropView {
  return clampView(size, { ...view, x: view.x + dx, y: view.y + dy });
}

/** `at`(손가락 사이·커서) 밑의 점이 제자리에 남게 키운다 */
export function zoom(size: Size, view: CropView, scale: number, at = { x: 0, y: 0 }): CropView {
  const next = between(scale, 1, MAX_ZOOM);
  const k = next / view.scale;
  return clampView(size, {
    scale: next,
    x: at.x - (at.x - view.x) * k,
    y: at.y - (at.y - view.y) * k,
  });
}

/** 동그라미를 감싸는 정사각형이 원본의 어디인지(px). 저장은 네모로 한다 — 크게 보기가 네모다 */
export function sourceSquare(size: Size, view: CropView): { x: number; y: number; side: number } {
  const short = Math.min(size.width, size.height);
  const side = short / view.scale;
  return {
    x: size.width / 2 - view.x * side - side / 2,
    y: size.height / 2 - view.y * side - side / 2,
    side,
  };
}
