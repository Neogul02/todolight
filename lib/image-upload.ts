import { createSupabaseBrowserClient } from '@/lib/supabase-browser';

/** 조직 아이콘은 작게만 쓴다 */
const ICON_SIZE = 256;
/** 프로필 사진은 눌러서 크게 본다(`PhotoViewer`) — 256px이면 폰 화면에서 흐리다. iOS `MeView`와 같은 값 */
const AVATAR_SIZE = 640;

type Square = { x: number; y: number; side: number };

/**
 * 원본을 그대로 올리면 3~5MB짜리 폰 사진이 그대로 올라간다.
 * 정사각형 `square`만 잘라 `size`px webp로 줄인 뒤 올린다 (256px 20KB · 640px 수십 KB 안팎).
 */
async function toSquareWebp(
  image: HTMLImageElement | ImageBitmap,
  square: Square,
  size: number
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('IMAGE_PROCESS_FAILED');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, square.x, square.y, square.side, square.side, 0, 0, size, size);

  const blob = await new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, 'image/webp', 0.85),
  );
  if (!blob) throw new Error('IMAGE_PROCESS_FAILED');
  return blob;
}

/**
 * 정사각형 이미지를 올리고 공개 URL을 돌려준다.
 * 경로는 대상마다 하나로 고정하고 덮어쓴다 — 파일이 쌓이지 않는 대신 브라우저가 옛 이미지를
 * 캐시하므로, 돌려주는 URL 끝에 버전 쿼리를 붙여 무효화한다.
 */
async function uploadSquare(bucket: string, path: string, blob: Blob): Promise<string> {
  const supabase = createSupabaseBrowserClient();

  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, blob, { contentType: 'image/webp', upsert: true });
  if (error) throw new Error(error.message);

  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return `${data.publicUrl}?v=${Date.now()}`;
}

async function removeFile(bucket: string, path: string): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.storage.from(bucket).remove([path]);
  // 파일이 이미 없어도 DB의 URL은 지워야 하므로 실패를 삼킨다
  if (error) console.error('[storage]', error.message);
}

/** `square`는 사용자가 동그라미에 맞춘 자리(`PhotoCropper`) — 화면에 보인 그 이미지에서 그대로 자른다 */
export async function uploadAvatar(
  userId: string,
  image: HTMLImageElement,
  square: Square
): Promise<string> {
  const blob = await toSquareWebp(image, square, AVATAR_SIZE);
  return uploadSquare('avatars', `${userId}/avatar.webp`, blob);
}

export const removeAvatar = (userId: string) => removeFile('avatars', `${userId}/avatar.webp`);

/** 조직 아이콘은 가운데를 자른다 */
export async function uploadOrgImage(orgId: string, file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('IMAGE_ONLY');
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const square = { x: (bitmap.width - side) / 2, y: (bitmap.height - side) / 2, side };
  const blob = await toSquareWebp(bitmap, square, ICON_SIZE);
  bitmap.close();
  return uploadSquare('org-images', `${orgId}/icon.webp`, blob);
}

export const removeOrgImage = (orgId: string) => removeFile('org-images', `${orgId}/icon.webp`);

/**
 * 업로드 실패를 화면 문구로. 이 모듈은 번역기를 모르므로 코드로 던지고, 부른 쪽이 `toast`
 * 네임스페이스로 옮긴다. 코드가 아닌 것(Storage 오류 등)은 그대로 보여 준다.
 */
export function uploadErrorMessage(
  err: unknown,
  t: (key: 'imageOnly' | 'imageProcessFailed') => string,
): string {
  const message = err instanceof Error ? err.message : String(err);
  if (message === 'IMAGE_ONLY') return t('imageOnly');
  if (message === 'IMAGE_PROCESS_FAILED') return t('imageProcessFailed');
  return message;
}
