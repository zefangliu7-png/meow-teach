import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  extractDocxText,
  normalizeCloudUrl,
  parseUploadedFile,
} from '../src/services/importer';

describe('unified file & cloud importer', () => {
  it('extracts clean paragraphs from a .docx Word file', async () => {
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      '<w:document><w:body><w:p><w:r><w:t>拉格朗日方程核心推导</w:t></w:r></w:p><w:p><w:r><w:t>L = T - V</w:t></w:r></w:p></w:body></w:document>'
    );
    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    const text = await extractDocxText(buf);
    expect(text).toContain('拉格朗日方程核心推导');
    expect(text).toContain('L = T - V');
  });

  it('parses standard MeowTeach deck JSON and plain Markdown files', async () => {
    const deckJson = JSON.stringify({
      title: '测试导入题库',
      questions: [{ id: 'q1', title: 'Q1', prompt: 'P1', difficulty: 'easy', tags: [], keyPoints: [], modelAnswer: 'A1' }],
    });
    const jsonFile = new File([deckJson], 'my-deck.json', { type: 'application/json' });
    const jsonItems = await parseUploadedFile(jsonFile);
    expect(jsonItems).toHaveLength(1);
    expect(jsonItems[0].kind).toBe('deck-json');
    expect(jsonItems[0].parsedDeck?.title).toBe('测试导入题库');

    const mdFile = new File(['# 虚位移原理\n理想约束力虚功之和为零。'], 'notes.md', { type: 'text/markdown' });
    const mdItems = await parseUploadedFile(mdFile);
    expect(mdItems).toHaveLength(1);
    expect(mdItems[0].kind).toBe('text');
    expect(mdItems[0].text).toContain('虚位移原理');
  });

  it('normalizes Google Drive and GitHub cloud URLs cleanly', () => {
    const gd = normalizeCloudUrl('https://drive.google.com/file/d/abc123XYZ/view?usp=sharing');
    expect(gd.fetchUrl).toBe('https://drive.google.com/uc?export=download&id=abc123XYZ');

    const gh = normalizeCloudUrl('https://github.com/user/repo/blob/main/notes.md');
    expect(gh.fetchUrl).toBe('https://raw.githubusercontent.com/user/repo/main/notes.md');
  });
});
