import JSZip from 'jszip';
import type { Deck } from '../types';

export type ImportedItemKind = 'text' | 'image' | 'deck-json';

export interface ImportedItem {
  id: string;
  name: string;
  size: number;
  kind: ImportedItemKind;
  /** Extracted plain text (for PDF / DOCX / MD / TXT / ZIP text) */
  text?: string;
  /** Base64 data URL (for images) */
  imageDataUrl?: string;
  mimeType?: string;
  /** Parsed Deck JSON ready for direct import */
  parsedDeck?: Deck;
  /** Short human-readable status summary */
  summary: string;
  error?: string;
}

function getExt(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : '';
}

function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(getExt(file.name));
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(blob);
  });
}

function tryParseDeckJson(rawText: string): Deck | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<Deck>;
    if (parsed && typeof parsed.title === 'string' && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
      return {
        id: `deck-import-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: parsed.title,
        description: parsed.description || '从本地文件导入的题库',
        category: parsed.category || '导入题库',
        icon: parsed.icon || 'BookOpen',
        color: parsed.color || 'amber',
        createdAt: Date.now(),
        questions: parsed.questions,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts readable paragraph text from a .docx buffer using JSZip.
 */
export async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) {
    throw new Error('未在 Word 文档中找到正文内容');
  }
  // Split paragraphs by </w:p> and extract <w:t> text nodes
  const paragraphs = docXml
    .split(/<\/w:p>/i)
    .map((p) => {
      const matches = p.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/gi) ?? [];
      return matches
        .map((m) =>
          m
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
        )
        .join('')
        .trim();
    })
    .filter(Boolean);

  return paragraphs.join('\n');
}

/**
 * Extracts readable text page-by-page from a .pdf buffer using pdfjs-dist.
 */
export async function extractPdfText(buffer: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  // Use official worker URL compatible with Vite / GitHub Pages
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
  }

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const maxPages = Math.min(pdf.numPages, 40);
  const pages: string[] = [];

  for (let i = 1; i <= maxPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (pageText) {
      pages.push(pageText);
    }
  }

  const fullText = pages.join('\n\n');
  if (!fullText.trim()) {
    throw new Error('该 PDF 可能是纯扫描图片版，请直接截图后用「图片上传」识题！');
  }
  return fullText;
}

/**
 * Parses any uploaded file (PDF, DOCX, MD, TXT, JSON, ZIP, or Image) into one or more ImportedItems.
 */
export async function parseUploadedFile(file: File): Promise<ImportedItem[]> {
  const ext = getExt(file.name);
  const baseId = `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  // 1. Image files
  if (isImageFile(file)) {
    const dataUrl = await readAsDataUrl(file);
    return [
      {
        id: baseId,
        name: file.name,
        size: file.size,
        kind: 'image',
        imageDataUrl: dataUrl,
        mimeType: file.type || 'image/jpeg',
        summary: '图片就绪（支持 AI 视觉识题）',
      },
    ];
  }

  // 2. JSON files (either MeowTeach deck JSON or raw text)
  if (ext === 'json') {
    const raw = await file.text();
    const deck = tryParseDeckJson(raw);
    if (deck) {
      return [
        {
          id: baseId,
          name: file.name,
          size: file.size,
          kind: 'deck-json',
          parsedDeck: deck,
          summary: `标准题库 JSON（含 ${deck.questions.length} 道题，可直接导入）`,
        },
      ];
    }
    return [
      {
        id: baseId,
        name: file.name,
        size: file.size,
        kind: 'text',
        text: raw,
        summary: `已提取文本 ${raw.length} 字`,
      },
    ];
  }

  // 3. Plain text / Markdown / CSV
  if (['txt', 'md', 'markdown', 'csv', 'tex'].includes(ext) || file.type.startsWith('text/')) {
    const text = (await file.text()).trim();
    return [
      {
        id: baseId,
        name: file.name,
        size: file.size,
        kind: 'text',
        text,
        summary: `已提取 ${text.length} 字`,
      },
    ];
  }

  // 4. Word .docx
  if (ext === 'docx') {
    const buf = await file.arrayBuffer();
    const text = await extractDocxText(buf);
    return [
      {
        id: baseId,
        name: file.name,
        size: file.size,
        kind: 'text',
        text,
        summary: `Word 文档解析成功（${text.length} 字）`,
      },
    ];
  }

  // 5. PDF
  if (ext === 'pdf' || file.type === 'application/pdf') {
    const buf = await file.arrayBuffer();
    const text = await extractPdfText(buf);
    return [
      {
        id: baseId,
        name: file.name,
        size: file.size,
        kind: 'text',
        text,
        summary: `PDF 解析成功（${text.length} 字）`,
      },
    ];
  }

  // 6. ZIP archive (batch unpack readable files inside)
  if (ext === 'zip' || file.type === 'application/zip') {
    const buf = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(buf);
    const results: ImportedItem[] = [];
    const entries = Object.values(zip.files).filter(
      (entry) => !entry.dir && !entry.name.startsWith('__MACOSX/') && !entry.name.split('/').pop()?.startsWith('.')
    );

    for (const entry of entries.slice(0, 12)) {
      const innerName = entry.name.split('/').pop() || entry.name;
      const innerExt = getExt(innerName);
      if (['txt', 'md', 'json', 'docx', 'pdf', 'png', 'jpg', 'jpeg', 'webp'].includes(innerExt)) {
        try {
          const blob = await entry.async('blob');
          const innerFile = new File([blob], innerName);
          const parsed = await parseUploadedFile(innerFile);
          results.push(...parsed);
        } catch {
          // Skip unreadable entry inside zip
        }
      }
    }

    if (results.length === 0) {
      throw new Error('压缩包中未找到可识别的文档或图片（支持 PDF / DOCX / MD / TXT / JSON / 图片）');
    }
    return results;
  }

  throw new Error(`暂不支持 .${ext || '未知'} 格式，请上传 PDF、Word(.docx)、Markdown、TXT、JSON、ZIP 或图片`);
}

/**
 * Normalizes popular cloud share URLs (Google Drive, GitHub) into direct-fetchable URLs
 * and fetches their content cleanly.
 */
export function normalizeCloudUrl(rawUrl: string): {
  fetchUrl: string;
  providerHint?: string;
} {
  const url = rawUrl.trim();

  // Google Drive share link: https://drive.google.com/file/d/<ID>/view...
  const gdriveMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (gdriveMatch) {
    return {
      fetchUrl: `https://drive.google.com/uc?export=download&id=${gdriveMatch[1]}`,
      providerHint: 'Google Drive',
    };
  }

  // GitHub blob URL -> raw URL
  const ghMatch = url.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
  if (ghMatch) {
    return {
      fetchUrl: `https://raw.githubusercontent.com/${ghMatch[1]}/${ghMatch[2]}/${ghMatch[3]}`,
      providerHint: 'GitHub',
    };
  }

  if (/pan\.baidu\.com/i.test(url)) {
    throw new Error('百度网盘分享页受登录与跨域保护，请先在百度网盘 App 中下载文件后，直接点「本地上传」或拖入此处！');
  }
  if (/docs\.qq\.com|kdocs\.cn|feishu\.cn/i.test(url)) {
    throw new Error('腾讯文档 / 金山文档 / 飞书文档受登录鉴权保护，请在文档右上角点「导出为 Word / PDF / Markdown」后直接拖入此处！');
  }

  return { fetchUrl: url };
}

export async function importFromCloudUrl(rawUrl: string): Promise<ImportedItem[]> {
  const { fetchUrl, providerHint } = normalizeCloudUrl(rawUrl);
  let res: Response;
  try {
    res = await fetch(fetchUrl);
  } catch {
    throw new Error(
      `${providerHint ? `${providerHint} ` : ''}链接受浏览器跨域（CORS）限制无法直连，请将文件下载到本地后直接拖入上传区！`
    );
  }
  if (!res.ok) {
    throw new Error(`云盘链接下载失败 (HTTP ${res.status})，请确认链接已设为「公开可读」或下载后本地上传。`);
  }
  const contentType = res.headers.get('content-type') || '';
  const urlName = decodeURIComponent(fetchUrl.split('/').pop()?.split('?')[0] || '云盘资料.txt');
  const blob = await res.blob();
  const ext = getExt(urlName);
  const guessedName = ext
    ? urlName
    : contentType.includes('pdf')
      ? '云盘文档.pdf'
      : contentType.includes('json')
        ? '云盘题库.json'
        : contentType.includes('image')
          ? '云盘图片.png'
          : '云盘笔记.md';

  const file = new File([blob], guessedName, { type: contentType });
  return parseUploadedFile(file);
}
