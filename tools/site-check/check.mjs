// aabconnecting.com SEO/GEO 기술 점검. 저장소 파일을 실제 페이지처럼 만들어 본 뒤 검사합니다.
// 실행: cd tools/site-check && npm install && npm run check   (파일을 고치지 않고 결과만 출력)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Liquid } from 'liquidjs';
import matter from 'gray-matter';
import { marked } from 'marked';
import * as cheerio from 'cheerio';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SITE = 'https://aabconnecting.com';
const YEAR = new Date(Date.now() + 9 * 3600e3).getUTCFullYear(); // 서울 기준 연도
const PERSON_ID = SITE + '/en/#minsun-cho';
const PERSON_NAMES = ['조민선', 'Minsun Cho'];
// 지금 경력 표기는 "10년차 / 10th year". 연차가 바뀌면 이 목록도 같이 고칩니다.
const STALE = [/nearly (10|ten) years/i, /almost (10|ten) years/i, /\b9\+? years/i, /9년차/, /9년 차/];
const WORDING = [[/이중언어 MC|한·영 MC|한영MC/, 'MC 표기는 "한영 MC" 또는 "영어 MC"로 씁니다']];

const found = { error: [], warn: [] };
const add = (lv, where, msg) => found[lv].push(`${where}: ${msg}`);
const rel = p => path.relative(ROOT, p).split(path.sep).join('/');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
  /^(\.|node_modules$|tools$)/.test(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(ROOT).map(rel);
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ---------- Jekyll 흉내 ----------
const engine = new Liquid({ root: [path.join(ROOT, '_includes')], jekyllInclude: true, dynamicPartials: false, timezoneOffset: 0 });
engine.registerFilter('absolute_url', u => /^https?:/.test(u) ? u : SITE + u);
engine.registerFilter('jsonify', v => JSON.stringify(v ?? null));
engine.registerFilter('divided_by', (a, b) => Number.isInteger(+a) && Number.isInteger(+b) ? Math.floor(a / b) : a / b); // Jekyll처럼 정수끼리는 정수로
engine.registerFilter('number_of_words', s => (String(s).match(/\S+/g) || []).length);
const posts = files.filter(f => /^_posts\/\d{4}-\d\d-\d\d-.+\.md$/.test(f)).sort().reverse().map(f => {
  const m = matter(read(f)); const b = path.basename(f, '.md');
  return { ...m.data, date: m.data.date || b.slice(0, 10), url: `/en/insights/${b.slice(11)}/`, content: marked.parse(m.content), _src: f };
});
posts.forEach((p, i) => { p.next = posts[i - 1]; p.previous = posts[i + 1]; });
const reviews = files.filter(f => /^_reviews\/.+\.md$/.test(f)).map(f => matter(read(f)).data);
const site = { posts, reviews };
const hasFM = s => /^---\r?\n/.test(s);
async function render(src, page) {
  const raw = read(src);
  if (!hasFM(raw)) return raw;
  const m = matter(raw);
  const data = { ...m.data, ...page };
  let out = await engine.parseAndRender(m.content, { site, page: data });
  let layout = data.layout;
  while (layout) {
    const l = matter(read(`_layouts/${layout}.html`));
    out = await engine.parseAndRender(l.content, { site, page: data, content: out });
    layout = l.data.layout;
  }
  return out;
}
const pages = [];
for (const f of files.filter(f => f.endsWith('.html') && !f.startsWith('_') && !f.startsWith('admin/'))) {
  const url = f === 'index.html' ? '/' : f.endsWith('/index.html') ? '/' + f.slice(0, -10) : '/' + f;
  pages.push({ src: f, url, html: await render(f, { url }) });
}
for (const p of posts) {
  const l = matter(read('_layouts/blog-post.html'));
  pages.push({ src: p._src, url: p.url, html: await engine.parseAndRender(l.content, { site, page: p, content: p.content }) });
}
const sitemap = await render('sitemap.xml', { url: '/sitemap.xml' });
const llms = files.includes('llms.txt') ? await render('llms.txt', { url: '/llms.txt' }) : '';

for (const p of pages) {
  p.$ = cheerio.load(p.html);
  p.noindex = /noindex/i.test(p.$('meta[name="robots"]').attr('content') || '');
  p.canonical = p.$('link[rel="canonical"]').attr('href') || '';
  p.indexable = !p.noindex && (!p.canonical || p.canonical === SITE + p.url);
  p.ids = new Set(p.$('[id]').map((_, e) => p.$(e).attr('id')).get());
}
const byUrl = new Map(pages.map(p => [p.url, p]));
const exists = u => byUrl.has(u) || files.includes(decodeURIComponent(u).replace(/^\//, '')) || ['/sitemap.xml', '/robots.txt', '/llms.txt', '/admin/'].includes(u);

// 실제 홈페이지와 비교하는 live.mjs가 쓰는 파일. DUMP=파일이름 으로 돌리면 저장소 기준 내용을 남깁니다.
if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, JSON.stringify({ pages: pages.map(p => ({ url: p.url, html: p.html })), files: { '/sitemap.xml': sitemap, '/llms.txt': llms, '/robots.txt': read('robots.txt') } }));

// ---------- 페이지별 점검 ----------
const titles = new Map(), descs = new Map();
for (const p of pages) {
  const { $, url } = p;
  const size = Buffer.byteLength(p.html);
  if (size > 200 * 1024) add('error', url, `HTML이 ${Math.round(size / 1024)}KB로 큽니다 (200KB 이하 권장)`);
  for (const m of p.html.matchAll(/data:[\w/+.-]+;base64,([A-Za-z0-9+/=]+)/g)) if (m[1].length > 2048) { add('error', url, '코드 안에 Base64 파일이 들어 있습니다'); break; }
  if (/\{\{|\{%/.test(p.html)) add('error', url, '처리되지 않은 템플릿 코드가 남아 있습니다');

  // 이미지, 링크
  $('img').each((_, e) => {
    const s = $(e).attr('src') || '';
    if ($(e).attr('alt') === undefined) add('warn', url, `alt 없는 이미지 ${s.slice(0, 80)}`);
    else if ($('html').attr('lang') === 'en' && /[가-힣]/.test($(e).attr('alt')) && !/[A-Za-z]/.test($(e).attr('alt'))) add('warn', url, `영문 페이지인데 사진 설명이 한글입니다 "${$(e).attr('alt')}"`);
    if (/^(https?:|data:|\/\/)/.test(s)) return;
    const f = new URL(s, SITE + url).pathname.slice(1);
    if (!files.includes(f)) add('error', url, `없는 이미지 ${s}`);
    else if (fs.statSync(path.join(ROOT, f)).size > 400 * 1024 && !$(e).closest('picture').find('source').length) add('warn', url, `큰 이미지 ${f} (${Math.round(fs.statSync(path.join(ROOT, f)).size / 1024)}KB)`);
  });
  $('a[href]').each((_, e) => {
    const h = $(e).attr('href').trim();
    if (h === '') return add('warn', url, `빈 링크 "${$(e).text().trim().slice(0, 30)}"`);
    if (h === '#') return;
    if (/^(mailto:|tel:|javascript:)/.test(h)) return;
    const u = new URL(h, SITE + url);
    if (u.origin !== SITE) { if (/google\.com\/url/.test(h)) add('error', url, `구글 경유 링크 ${h.slice(0, 80)}`); return; }
    if (!exists(u.pathname)) return add('error', url, `깨진 링크 ${h}`);
    const t = byUrl.get(u.pathname);
    if (u.hash.length > 1 && t && !t.ids.has(decodeURIComponent(u.hash.slice(1)))) add('warn', url, `없는 위치로 가는 링크 ${h}`);
  });
  const text = $('body').clone().find('script,style').remove().end().text().replace(/\s+/g, ' ');
  for (const re of STALE) { const n = (p.html.match(new RegExp(re.source, 'gi')) || []).length; if (n) add('warn', url, `예전 경력 표기 ${re} ${n}곳`); }
  for (const [re, msg] of WORDING) if (re.test(text)) add('warn', url, msg);
  for (const m of text.matchAll(/©\s*(\d{4})(?:\s*[-–]\s*(\d{4}))?/g)) if (Number(m[2] || m[1]) !== YEAR) add('warn', url, `저작권 연도 ${m[0]} (올해 ${YEAR})`);

  if (!p.indexable) continue;
  // 검색에 나오는 페이지만
  const h1 = $('h1');
  if (h1.length !== 1) add('error', url, `h1이 ${h1.length}개입니다`);
  else if (!h1.text().trim()) add('error', url, 'h1이 비어 있습니다');
  let last = 0;
  $('h1,h2,h3,h4').each((_, e) => { const n = +e.tagName[1]; if (last && n > last + 1) add('warn', url, `제목 단계가 건너뜁니다 h${last} → h${n} "${$(e).text().trim().slice(0, 30)}"`); last = n; });
  if (!$('html').attr('lang')) add('error', url, 'html lang 없음');
  const title = $('head > title').text().trim(), desc = ($('meta[name="description"]').attr('content') || '').trim();
  if (!title) add('error', url, 'title 없음'); if (!desc) add('error', url, 'meta description 없음');
  for (const [map, v, n] of [[titles, title, 'title'], [descs, desc, 'description']]) if (v) { if (map.has(v)) add('warn', url, `${n}이 ${map.get(v)}와 같습니다`); else map.set(v, url); }
  if (!p.canonical) add('error', url, 'canonical 없음');
  for (const k of ['og:title', 'og:description', 'og:image', 'og:url']) if (!$(`meta[property="${k}"]`).attr('content')) add('warn', url, `${k} 없음`);
  if (!$('meta[property="og:site_name"]').attr('content')) add('warn', url, 'og:site_name 없음');
  if (!$('meta[name="twitter:card"]').attr('content')) add('warn', url, 'twitter:card 없음');
  const ogu = $('meta[property="og:url"]').attr('content'); if (ogu && p.canonical && ogu !== p.canonical) add('warn', url, `og:url(${ogu})과 canonical이 다릅니다`);
  const ogi = $('meta[property="og:image"]').attr('content'); if (ogi?.startsWith(SITE) && !exists(new URL(ogi).pathname)) add('error', url, `og:image 파일 없음 ${ogi}`);
  p.alts = {};
  $('link[rel="alternate"][hreflang]').each((_, e) => { p.alts[$(e).attr('hreflang')] = $(e).attr('href'); });

  // 구조화 데이터
  const nodes = [];
  $('script[type="application/ld+json"]').each((i, e) => {
    let d; try { d = JSON.parse($(e).html()); } catch (x) { return add('error', url, `구조화 데이터 ${i + 1}번 문법 오류: ${x.message}`); }
    for (const n of [].concat(d['@graph'] || d)) nodes.push(n);
  });
  if (!nodes.length) add('warn', url, '구조화 데이터 없음');
  const count = {};
  for (const n of nodes) for (const t of [].concat(n['@type'])) count[t] = (count[t] || 0) + 1;
  for (const t of ['Person', 'ProfessionalService', 'Organization', 'LocalBusiness', 'WebSite', 'FAQPage', 'Article']) if (count[t] > 1) add('error', url, `${t} 구조화 데이터가 ${count[t]}번 중복됩니다`);
  const visit = (n, top) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(x => visit(x, false));
    if (n['@type'] === 'Person' && PERSON_NAMES.includes(n.name)) {
      p.hasPerson = true;
      if (n['@id'] !== PERSON_ID) add('warn', url, `Person "${n.name}"에 공통 @id가 없습니다`);
      if (n.sameAs) (p.sameAs ??= []).push(n.sameAs);
    }
    if (n.aggregateRating) add('error', url, '자체 평점(aggregateRating)이 들어 있습니다 (구글 정책 위반 소지)');
    if (n['@type'] === 'Question' && n.acceptedAnswer?.text) {
      const c = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (!text.includes(c(n.name)) || !text.includes(c(n.acceptedAnswer.text))) add('warn', url, `FAQ 구조화 데이터가 화면 글과 다릅니다 "${n.name}"`);
    }
    for (const [k, v] of Object.entries(n)) {
      for (const s of [].concat(v)) if (typeof s === 'string' && s.startsWith(SITE) && !k.startsWith('@') && !exists(new URL(s).pathname || '/')) add('error', url, `구조화 데이터의 없는 주소 ${s}`);
      visit(v, false);
    }
  };
  nodes.forEach(n => visit(n, true));
}

// ---------- 페이지끼리 비교 ----------
for (const p of pages) if (!p.noindex && p.canonical && p.canonical !== SITE + p.url) {
  const t = byUrl.get(p.canonical.startsWith(SITE) ? p.canonical.slice(SITE.length) || '/' : '');
  if (!t || t.canonical !== p.canonical) add('error', p.url, `canonical이 대표 페이지를 가리키지 않습니다 ${p.canonical}`);
  else {
    const c = x => x.$('body').clone().find('script,style').remove().end().text().replace(/\s+/g, '');
    if (c(p) !== c(t)) add('warn', p.url, `같은 페이지인데 화면 글이 ${t.url}와 다릅니다`);
  }
}
for (const p of pages) if (p.hasPerson && !p.sameAs) add('warn', p.url, '대표 인물 정보에 외부 프로필 연결(sameAs)이 없습니다');
const core = (byUrl.get('/en/')?.sameAs?.[0] || []).filter(u => !u.startsWith(SITE));
for (const p of pages) for (const s of p.sameAs || []) for (const u of core) if (!s.includes(u)) add('warn', p.url, `sameAs에 프로필 빠짐 ${u}`);
for (const p of pages.filter(p => p.indexable)) for (const [lang, href] of Object.entries(p.alts || {})) {
  const t = byUrl.get(new URL(href).pathname);
  if (!t) add('error', p.url, `hreflang ${lang} 주소가 없습니다 ${href}`);
  else if (t !== p && !Object.values(t.alts || {}).includes(SITE + p.url)) add('error', p.url, `hreflang이 서로 연결돼 있지 않습니다 ${href}`);
}
const shallow = execFileSync('git', ['-C', ROOT, 'rev-parse', '--is-shallow-repository']).toString().trim() === 'true';
const sm = new Map([...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(m => [new URL(m[1].match(/<loc>(.*?)<\/loc>/)[1].trim()).pathname, m[1].match(/<lastmod>(.*?)<\/lastmod>/)?.[1].trim()]));
for (const [u, mod] of sm) {
  const p = byUrl.get(u);
  if (!p) { add('error', 'sitemap.xml', `없는 페이지 ${u}`); continue; }
  if (!p.indexable) add('error', 'sitemap.xml', `검색 제외 페이지가 들어 있습니다 ${u}`);
  if (!mod) { add('warn', 'sitemap.xml', `lastmod 없음 ${u}`); continue; }
  if (shallow || u === '/en/insights/' || p.src.startsWith('_posts/')) continue;
  const d = execFileSync('git', ['-C', ROOT, 'log', '-1', '--date=format-local:%Y-%m-%d', '--format=%ad', '--', p.src], { env: { ...process.env, TZ: 'Asia/Seoul' } }).toString().trim();
  if (d && mod < d) add('warn', 'sitemap.xml', `${u} 수정일이 ${mod}인데 실제로는 ${d}에 바뀌었습니다`);
}
for (const p of pages) if (p.indexable && !sm.has(p.url)) add('error', 'sitemap.xml', `빠진 페이지 ${p.url}`);
const robots = read('robots.txt');
if (!robots.includes(`Sitemap: ${SITE}/sitemap.xml`)) add('error', 'robots.txt', '사이트맵 주소가 없습니다');
if (/^Disallow:\s*\/\s*$/m.test(robots)) add('error', 'robots.txt', '전체 차단(Disallow: /)이 들어 있습니다');
if (!llms) add('warn', 'llms.txt', '파일이 없습니다');
else {
  for (const m of llms.matchAll(/\]\((https:\/\/aabconnecting\.com[^)]*)\)/g)) if (!exists(new URL(m[1]).pathname)) add('error', 'llms.txt', `없는 주소 ${m[1]}`);
  for (const p of pages) if (p.indexable && !llms.includes(`(${SITE}${p.url})`)) add('warn', 'llms.txt', `빠진 페이지 ${p.url}`);
}

console.log(`페이지 ${pages.length}개 점검 (검색에 나오는 페이지 ${pages.filter(p => p.indexable).length}개)${shallow ? ' / 얕은 복제본이라 사이트맵 수정일은 확인하지 못함' : ''}`);
for (const p of pages) console.log(`  ${p.indexable ? '검색' : '제외'} ${p.url} ${Math.round(Buffer.byteLength(p.html) / 1024)}KB`);
for (const [lv, name] of [['error', '꼭 고칠 것'], ['warn', '확인할 것']]) { console.log(`\n[${name}] ${found[lv].length}건`); found[lv].forEach(x => console.log(' - ' + x)); }
process.exitCode = found.error.length ? 1 : 0;
