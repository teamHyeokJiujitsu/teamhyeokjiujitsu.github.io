import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';
import { remark } from 'remark';
import remarkRehype from 'remark-rehype';
import rehypeSanitize from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';
import DOMPurify from 'isomorphic-dompurify';

const ROOT = process.cwd();

type BaseMeta = {
  slug: string;
  title: string;
  date: string;
  tags?: string[];
  excerpt?: string;
  cover?: string;
};

export type NewsMeta = BaseMeta & {
  sourceName?: string;
  sourceUrl?: string;
};

export type EventMeta = BaseMeta & {
  city?: string;
  venue?: string;
  registrationUrl?: string;
  organizer?: string;
  sourceUrl?: string;
  regDeadline?: string;
  /** 여러 날 열리는 대회의 마지막 날(YYYY-MM-DD). 하루짜리면 없음. */
  endDate?: string;
  /** 유술가들 대회 상세 주소 — 빌드 때 받은 목록에 있으면 최종 주소, 없으면 /t/{slug}(유술가들이 301 로 넘긴다). */
  yusulgaHref: string;
};

/**
 * 유술가들 '짧은 주소 → 최종 주소' 목록(data/yusulga-paths.json) — 배포 워크플로가 빌드 직전에 yusulga.com/t/paths.json 을 받아 둔다.
 * 최종 주소로 바로 링크하면 구글 크롤링이 301 에 헛돌지 않는다. 파일이 없거나 깨졌으면 빈 목록(→ 예전처럼 /t/).
 */
let yusulgaPathsCache: Record<string, string> | null = null;
function yusulgaPaths(): Record<string, string> {
  if (yusulgaPathsCache) return yusulgaPathsCache;
  try {
    const raw = fs.readFileSync(path.join(ROOT, 'data', 'yusulga-paths.json'), 'utf-8');
    const parsed = JSON.parse(raw);
    yusulgaPathsCache = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    yusulgaPathsCache = {};
  }
  return yusulgaPathsCache!;
}

export function yusulgaHref(slug: string): string {
  const p = yusulgaPaths()[slug];
  return typeof p === 'string' && p.startsWith('/tournaments/') ? `https://yusulga.com${p}` : `https://yusulga.com/t/${slug}`;
}

function readDir(dir: string) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.md') || f.endsWith('.mdx'));
}

export function getAllNewsMeta(): NewsMeta[] {
  const dir = path.join(ROOT, 'content', 'news');
  const files = readDir(dir);
  const items = files.map(file => {
    const raw = fs.readFileSync(path.join(dir, file), 'utf-8');
    const { data } = matter(raw);
    const slug = file.replace(/\.mdx?$/, '');
    return {
      slug,
      title: String(data.title || slug),
      date: String(data.date || ''),
      tags: (data.tags as string[]) || [],
      excerpt: String(data.excerpt || ''),
      cover: String(data.cover || ''),
      sourceName: String(data.sourceName || ''),
      sourceUrl: String(data.sourceUrl || ''),
    } as NewsMeta;
  });
  return items.sort((a, b) => (a.date > b.date ? -1 : 1));
}

export function getAllEventsMeta(): EventMeta[] {
  const dir = path.join(ROOT, 'content', 'events');
  const files = readDir(dir);
  const items = files.map(file => {
    const raw = fs.readFileSync(path.join(dir, file), 'utf-8');
    const { data } = matter(raw);
    const slug = file.replace(/\.mdx?$/, '');
    let tags = ((data.tags as string[]) || []).map(t => t.toLowerCase());
    if (tags.some(t => t.endsWith('jjf'))) tags.push('jjf');
    if (tags.includes('woman') && !tags.includes('women')) tags.push('women');
    tags = Array.from(new Set(tags));
    return {
      slug,
      title: String(data.title || slug),
      date: String(data.date || ''),
      tags,
      excerpt: String(data.excerpt || ''),
      cover: String(data.cover || ''),
      city: String(data.city || ''),
      venue: String(data.venue || ''),
      registrationUrl: String(data.registrationUrl || ''),
      organizer: String(data.organizer || ''),
      sourceUrl: String(data.sourceUrl || ''),
      regDeadline: data.regDeadline ? String(data.regDeadline) : undefined,
      endDate: data.endDate ? String(data.endDate) : undefined,
      yusulgaHref: yusulgaHref(slug),
    } as EventMeta;
  });
  return items.sort((a, b) => {
    const aDate = a.date || '';
    const bDate = b.date || '';
    if (!aDate && !bDate) return 0;
    if (!aDate) return 1;
    if (!bDate) return -1;
    return aDate.localeCompare(bDate);
  });
}

async function markdownToSafeHtml(content: string) {
  const processed = await remark()
    .use(remarkRehype)
    .use(rehypeSanitize)
    .use(rehypeStringify)
    .process(content);
  const html = processed.toString();
  return DOMPurify.sanitize(html);
}

export async function getNewsHtmlBySlug(slug: string) {
  const fileMd = path.join(ROOT, 'content', 'news', `${slug}.md`);
  const fileMdx = path.join(ROOT, 'content', 'news', `${slug}.mdx`);
  const file = fs.existsSync(fileMd) ? fileMd : fileMdx;
  const raw = fs.readFileSync(file, 'utf-8');
  const { content } = matter(raw);
  return markdownToSafeHtml(content);
}

export async function getEventHtmlBySlug(slug: string) {
  const fileMd = path.join(ROOT, 'content', 'events', `${slug}.md`);
  const fileMdx = path.join(ROOT, 'content', 'events', `${slug}.mdx`);
  const file = fs.existsSync(fileMd) ? fileMd : fileMdx;
  const raw = fs.readFileSync(file, 'utf-8');
  const { content } = matter(raw);
  return markdownToSafeHtml(content);
}
