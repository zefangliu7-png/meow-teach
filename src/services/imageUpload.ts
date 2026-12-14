import type { SolutionPhoto } from '../types';

export const MAX_SOLUTION_PHOTOS = 3;
const MAX_DATA_URL_BYTES = 3.5 * 1024 * 1024;
const TOO_LARGE = '图片过大，请裁切或重新拍摄清晰的解答过程';

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const fail = () => reject(new Error('图片读取失败，请重新选择图片。'));
    reader.onerror = reader.onabort = fail;
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : fail();
    reader.readAsDataURL(blob);
  });
}

function imageBytes(url: string): number {
  const length = url.length - url.indexOf(',') - 1;
  return Math.floor(length * 3 / 4) - (url.endsWith('==') ? 2 : url.endsWith('=') ? 1 : 0);
}

async function resize(original: string, maxEdge: number, quality: number): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return original;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return original;

  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = reject;
    image.src = original;
  });
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height) return original;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const render = (ratio: number, jpegQuality: number) => {
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    // Keep transparent paper white when converting handwritten notes to JPEG.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', jpegQuality);
    return url.startsWith('data:image/jpeg;base64,') && imageBytes(url) <= imageBytes(original)
      ? url : original;
  };
  const first = render(scale, quality);
  return first.length <= MAX_DATA_URL_BYTES ? first : render(scale * 0.75, quality * 0.8);
}

export async function compressSolutionImage(
  file: File, maxEdge = 1600, quality = 0.82
): Promise<SolutionPhoto> {
  const ext = file.name.match(/\.(png|jpe?g|webp|heic|heif|gif|bmp)$/i)?.[1].toLowerCase();
  if (!file.type.startsWith('image/') && !ext) throw new Error('请选择解答过程的图片文件。');
  if (file.size > 20 * 1024 * 1024) throw new Error('原图不能超过 20 MB，请裁切或重新拍摄。');
  if (!file.size) throw new Error('图片为空，请重新选择图片。');

  const type = file.type.startsWith('image/') ? file.type : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
  const original = await readDataUrl(file.type === type ? file : file.slice(0, file.size, type));
  // Some browsers can upload formats (e.g. HEIC) they cannot decode on canvas.
  const dataUrl = await resize(original, maxEdge, quality).catch(() => original);
  // A base64 data URL is ASCII, so its length also bounds the upload in bytes.
  if (dataUrl.length > MAX_DATA_URL_BYTES) throw new Error(TOO_LARGE);
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `photo-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: file.name,
    dataUrl,
    mimeType: dataUrl.slice(5, dataUrl.indexOf(';')),
    size: imageBytes(dataUrl),
  };
}
