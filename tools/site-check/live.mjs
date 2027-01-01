// 실제 홈페이지(aabconnecting.com)를 열어 저장소 내용과 같은지, 화면이 깨지지 않았는지 봅니다.
// GitHub Actions(.github/workflows/live-check.yml)에서 돌고, 결과는 실행 기록(log)에, 화면 사진은 첨부 파일에 남습니다.
// 파일을 고치거나 어디에 로그인하지 않습니다.
import fs from 'node:fs';
import dns from 'node:dns/promises';
import * as cheerio from 'cheerio';
import { chromium } from 'playwright-core';

const SITE = 'https://aabconnecting.com';
const repo = JSON.parse(fs.readFileSync(process.env.DUMP || 'dump.json', 'utf8'));
const SHOTS = process.env.SHOTS || 'shots';
fs.mkdirSync(SHOTS, { recursive: true });
const bad = [], note = [];
const line = s => console.log(s);
const fresh = u => u + (u.includes('?') ? '&' : '?') + 'v=' + Date.now(); // 저장된 옛 화면을 피하려고 붙입니다
const get = async (u, o = {}) => { try { return await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(30000), ...o }); } catch (e) { return { status: 0, error: e.cause?.code || e.name, headers: new Headers(), text: async () => '' }; } };

// Cloudflare가 가린 이메일을 되돌리고, 따옴표와 빈칸 차이는 무시합니다.
const unmask = h => { let k = parseInt(h.slice(0, 2), 16), o = ''; for (let i = 2; i < h.length; i += 2) o += String.fromCharCode(parseInt(h.substr(i, 2), 16) ^ k); return o; };
const textOf = html => {
  const $ = cheerio.load(html);
  $('[data-cfemail]').each((_, e) => { $(e).replaceWith(unmask($(e).attr('data-cfemail'))); });
  $('script,style,noscript').remove();
  return $('body').text().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[–—]|--+/g, '-').replace(/\s+/g, '');
};
const diffAt = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return `실제 "${a.slice(Math.max(0, i - 15), i + 25)}" / 저장소 "${b.slice(Math.max(0, i - 15), i + 25)}"`; };

line('== 내용 비교 (실제 홈페이지와 저장소)');
for (const p of repo.pages) {
  const r = await get(fresh(SITE + p.url)); const html = await r.text();
  if (r.status !== 200) { bad.push(`${p.url} 접속 ${r.status} ${r.error || ''}`); line(`  ${p.url} 접속 ${r.status}`); continue; }
  const a = textOf(html), b = textOf(p.html), same = a === b;
  if (/\{\{|\{%/.test(cheerio.load(html)('body').text())) bad.push(`${p.url} 처리되지 않은 코드가 화면에 보입니다`);
  if (!same) bad.push(`${p.url} 저장소와 글이 다릅니다: ${diffAt(a, b)}`);
  line(`  ${p.url} 200 ${same ? '같음' : '다름'} (${Math.round(Buffer.byteLength(html) / 1024)}KB)`);
}
for (const [u, want] of Object.entries(repo.files)) {
  const r = await get(fresh(SITE + u)); const got = await r.text(); const n = s => s.replace(/\s+/g, '');
  const same = r.status === 200 && n(got) === n(want);
  if (!same) bad.push(`${u} ${r.status === 200 ? '저장소와 다릅니다: ' + diffAt(n(got), n(want)) : '접속 ' + r.status}`);
  line(`  ${u} ${r.status} ${same ? '같음' : '다름'}`);
}
const missing = await get(fresh(SITE + '/no-such-page-check/'));
if (missing.status !== 404) bad.push(`없는 주소인데 ${missing.status}로 답합니다`);

line('== 주소 연결');
for (const u of ['http://aabconnecting.com/', 'https://www.aabconnecting.com/', 'https://interpret.aabconnecting.com/', 'https://interpret-aabconnecting.netlify.app/']) {
  const r = await get(u), h = new URL(u).hostname;
  const cname = await dns.resolveCname(h).catch(() => []), ip = await dns.resolve4(h).catch(() => []);
  line(`  ${u} 접속 ${r.status || r.error} ${r.headers.get('location') ? '→ ' + r.headers.get('location') : ''} [DNS ${cname.join(',') || ip.join(',') || '없음'}]`);
}

line('== 화면 (PC 1280, 휴대폰 390)');
const browser = await chromium.launch({ channel: 'chrome' });
for (const [w, h] of [[1280, 800], [390, 844]]) for (const p of repo.pages) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, locale: 'ko-KR' });
  const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 120)));
  try {
    await page.goto(fresh(SITE + p.url), { waitUntil: 'load', timeout: 45000 });
    await page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = 'auto';
      document.querySelectorAll('img').forEach(i => { i.loading = 'eager'; });
      for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); }
      scrollTo(0, 0);
    });
    await page.waitForTimeout(1500);
    const s = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, imgs: document.images.length, broken: [...document.images].filter(x => !x.naturalWidth).map(x => x.currentSrc || x.src) }));
    if (s.over > 1) bad.push(`${p.url} (${w}) 화면이 옆으로 ${s.over}px 넘칩니다`);
    for (const b of s.broken) bad.push(`${p.url} (${w}) 안 보이는 사진 ${b}`);
    if (errs.length) note.push(`${p.url} (${w}) 스크립트 오류 ${errs.join(' | ')}`);
    await page.screenshot({ path: `${SHOTS}/${(p.url.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'home')}-${w}.png`, fullPage: true });
    line(`  ${w} ${p.url} 사진 ${s.imgs}장, 안 보이는 사진 ${s.broken.length}장, 넘침 ${Math.max(0, s.over)}px`);
  } catch (e) { bad.push(`${p.url} (${w}) 화면을 열지 못했습니다 ${e.message.split('\n')[0]}`); }
  await page.close();
}

// LinkedIn은 자동 접속을 허용하지 않아 넣지 않습니다. 대표가 직접 눌러 확인합니다.
line('== 외부 프로필');
for (const [name, u] of [
  ['ProZ', 'https://www.proz.com/interpreter/4846654'],
  ['interpreters.travel', 'https://www.interpreters.travel/en/seoul/2161/interpreter/65967'],
  ['Lingohaus', 'https://lingohaus.com/en/all-interpreters/277959-ID277959-English-Korean-Seoul-South-Korea'],
  ['크몽', 'https://kmong.com/gig/140985'],
  ['숨고', 'https://soomgo.com/profile/users/351644'],
]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'ko-KR' });
  try {
    const r = await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 45000 }); await page.waitForTimeout(6000);
    const t = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
    const who = /Minsun|조민선|올어바웃커넥팅/.test(t), nums = [...t.matchAll(/(?:리뷰|후기|평점|reviews?|rating)[^가-힣A-Za-z]{0,12}\d[\d.,]*|\d[\d.,]*\s*(?:개의?\s*)?(?:리뷰|후기|reviews?)/gi)].map(m => m[0].trim()).slice(0, 6);
    line(`  ${name} 접속 ${r?.status()} ${who ? '프로필 보임' : '이름 확인 못 함'} "${(await page.title()).slice(0, 60)}" ${nums.length ? '[' + nums.join(' / ') + ']' : ''}`);
    if (r?.status() === 404 || r?.status() === 410) bad.push(`${name} 프로필이 없어졌습니다 (${r.status()})`);
    else if (!who) note.push(`${name} 확인 못 함 (접속 ${r?.status()})`);
  } catch (e) { note.push(`${name} 확인 못 함 (${e.message.split('\n')[0].slice(0, 100)})`); line(`  ${name} 확인 못 함`); }
  await page.close();
}
await browser.close();

line(`\n[실제 홈페이지 문제] ${bad.length}건`); bad.forEach(x => line(' - ' + x));
line(`\n[참고] ${note.length}건`); note.forEach(x => line(' - ' + x));
