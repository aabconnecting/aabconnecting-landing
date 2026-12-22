/* 홈페이지 관리: 글과 후기를 GitHub 저장소에 파일로 올립니다. 올라가면 1~2분 뒤 홈페이지가 자동으로 다시 만들어집니다. */
(function () {
  'use strict';
  var REPO = 'aabconnecting/aabconnecting-landing', BRANCH = 'main', API = 'https://api.github.com/repos/' + REPO;
  var TOK = 'aab_gh_token', DRAFT = 'aab_post_draft';
  var TOPICS = ['Interpretation', 'IR & Investment', 'Korea Market Entry', 'Events & MC'];
  var $ = function (id) { return document.getElementById(id); };
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  var token = store.get(TOK) || '';

  /* ---------- 공통 ---------- */
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { n[k] = props[k]; });
    (kids || []).forEach(function (c) { n.append(c); });
    return n;
  }
  var toastTimer;
  function toast(msg, href, label) {
    var t = $('toast'); t.textContent = msg;
    if (href) t.append(el('a', { href: href, target: '_blank', rel: 'noopener', textContent: label }));
    t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 9000);
  }
  function ask(msg, yes) {
    return new Promise(function (res) {
      var d = $('dlg'); $('dlgmsg').textContent = msg; $('dlgyes').textContent = yes;
      d.returnValue = '';
      $('dlgyes').onclick = function () { d.close('yes'); };
      $('dlgno').onclick = function () { d.close('no'); };
      d.onclose = function () { res(d.returnValue === 'yes'); };
      d.showModal();
    });
  }
  function why(e) {
    if (e.status === 401) return '연결이 만료되었습니다. 연결 메뉴에서 열쇠를 새로 만들어 넣어 주세요.';
    if (e.status === 403 || e.status === 404) return '올릴 권한이 없습니다. 열쇠를 만들 때 저장소(aabconnecting-landing)와 Contents: Read and write를 골랐는지 확인해 주세요.';
    if (e.status) return '올리지 못했습니다. 잠시 후 다시 눌러 주세요. (' + e.status + ')';
    return '인터넷 연결을 확인한 뒤 다시 눌러 주세요.';
  }
  async function api(path, method, body, tok) {
    var h = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, t = tok || token;
    if (t) h.Authorization = 'Bearer ' + t;
    var r = await fetch(API + path, { method: method || 'GET', headers: h, cache: 'no-store', body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) { var e = new Error('GitHub ' + r.status); e.status = r.status; throw e; }
    return r.status === 204 ? null : r.json();
  }
  function utf8(b64) { return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), function (c) { return c.charCodeAt(0); })); }

  /* 여러 파일을 한 번에 올립니다. files: [{path, text} | {path, b64} | {path, del:true}] */
  async function commit(files, message) {
    var tree = [];
    for (var f of files) {
      if (f.del) tree.push({ path: f.path, mode: '100644', type: 'blob', sha: null });
      else if (f.b64) tree.push({ path: f.path, mode: '100644', type: 'blob', sha: (await api('/git/blobs', 'POST', { content: f.b64, encoding: 'base64' })).sha });
      else tree.push({ path: f.path, mode: '100644', type: 'blob', content: f.text });
    }
    for (var i = 0; ; i++) {
      var head = (await api('/git/ref/heads/' + BRANCH)).object.sha;
      var base = (await api('/git/commits/' + head)).tree.sha;
      var t = await api('/git/trees', 'POST', { base_tree: base, tree: tree });
      var c = await api('/git/commits', 'POST', { message: message, tree: t.sha, parents: [head] });
      try { return await api('/git/refs/heads/' + BRANCH, 'PATCH', { sha: c.sha }); }
      catch (e) { if (e.status !== 422 || i > 1) throw e; }
    }
  }
  function parse(src) {
    var m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(src.replace(/\r/g, '')), d = {};
    if (!m) return { data: d, body: src };
    m[1].split('\n').forEach(function (l) {
      var k = /^([a-z_]+):\s*(.*)$/.exec(l); if (!k) return;
      var v = k[2].trim();
      if (v[0] === '"') { try { v = JSON.parse(v); } catch (e) {} } else if (/^\d+$/.test(v)) v = +v;
      d[k[1]] = v;
    });
    return { data: d, body: m[2] };
  }
  function front(d) {
    return '---\n' + Object.keys(d).filter(function (k) { return d[k] !== '' && d[k] != null; }).map(function (k) {
      return k + ': ' + (typeof d[k] === 'number' || k === 'date' || k === 'updated' ? d[k] : JSON.stringify(d[k]));
    }).join('\n') + '\n---\n';
  }
  var cache = {};
  async function list(dir) {
    var items = (await api('/contents/' + dir + '?ref=' + BRANCH)).filter(function (f) { return /\.md$/.test(f.name); });
    var out = await Promise.all(items.map(async function (f) {
      if (!cache[f.sha]) cache[f.sha] = parse(utf8((await api('/git/blobs/' + f.sha)).content));
      return { path: f.path, name: f.name, data: cache[f.sha].data, body: cache[f.sha].body };
    }));
    return out.sort(function (a, b) { return a.name < b.name ? 1 : -1; });
  }

  /* ---------- 메뉴와 연결 ---------- */
  var tab = '', backTo = '';
  function go(name) {
    tab = name;
    document.querySelectorAll('[data-pane]').forEach(function (p) { p.hidden = p.dataset.pane !== name; });
    document.querySelectorAll('[data-tab]').forEach(function (b) { b.toggleAttribute('aria-current', b.dataset.tab === name); });
    if (name === 'blog' && !$('bloglist').hidden) loadPosts();
    if (name === 'review') loadReviews();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { backTo = ''; if (location.hash) history.replaceState(null, '', location.pathname); go(b.dataset.tab); }; });
  function showLink() { $('linked').hidden = !token; $('notlinked').hidden = !!token; document.querySelector('[data-pane=link] h1').textContent = token ? '연결됨' : '처음 한 번만 연결해 주세요'; }
  function needLink() { if (token) return false; backTo = tab; go('link'); toast('먼저 연결해 주세요. 쓰신 내용은 그대로 남아 있습니다.'); return true; }

  $('linkbtn').onclick = async function () {
    var t = $('tok').value.trim(), b = this; $('tokerr').textContent = '';
    if (!/^(github_pat_|ghp_)\w+$/.test(t)) { $('tokerr').textContent = 'github_pat_로 시작하는 글자를 빠짐없이 붙여 넣어 주세요.'; return; }
    b.disabled = true; b.textContent = '확인 중';
    try {
      await api('/git/blobs', 'POST', { content: 'ok', encoding: 'utf-8' }, t); // 쓰기 권한 확인. 홈페이지에는 아무 변화가 없습니다.
      token = t; $('tok').value = '';
      if (!store.set(TOK, t)) toast('이 브라우저는 저장이 막혀 있어 창을 닫으면 다시 연결해야 합니다.'); else toast('연결되었습니다.');
      showLink(); if (backTo) { var g = backTo; backTo = ''; go(g); }
    } catch (e) { $('tokerr').textContent = e.status === 401 ? '열쇠가 맞지 않습니다. 다시 복사해 붙여 넣어 주세요.' : why(e); }
    b.disabled = false; b.textContent = '연결하기';
  };
  $('unlink').onclick = async function () {
    if (!await ask('이 기기에서 연결을 끊을까요? 홈페이지에 올라간 글은 그대로입니다.', '연결 끊기')) return;
    token = ''; store.del(TOK); showLink();
  };

  /* ---------- 블로그 ---------- */
  var posts = null, P = null; // P: 지금 쓰고 있는 글
  async function loadPosts() {
    var ul = $('postrows'); $('draftbox').hidden = !store.get(DRAFT);
    ul.replaceChildren(el('li', { className: 'none', textContent: '불러오는 중' }));
    try { posts = await list('_posts'); } catch (e) { ul.replaceChildren(el('li', { className: 'none', textContent: '목록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.' })); return; }
    $('topics').replaceChildren.apply($('topics'), TOPICS.concat(posts.map(function (p) { return p.data.topic; })).filter(function (t, i, a) { return t && a.indexOf(t) === i; }).map(function (t) { return el('option', { value: t }); }));
    if (!posts.length) { ul.replaceChildren(el('li', { className: 'none', textContent: '아직 올린 글이 없습니다. 첫 글을 올리면 영문 홈페이지에 Blog 메뉴가 생깁니다.' })); return; }
    ul.replaceChildren.apply(ul, posts.map(function (p) {
      var slug = p.name.slice(11, -3);
      return el('li', {}, [
        el('div', {}, [el('b', { textContent: p.data.title || slug, lang: 'en' }), el('span', { textContent: p.name.slice(0, 10) + (p.data.topic ? ' · ' + p.data.topic : '') })]),
        el('a', { className: 'textbtn', href: '/en/blog/' + slug + '/', target: '_blank', rel: 'noopener', textContent: '보기' }),
        el('button', { type: 'button', className: 'ghost', textContent: '고치기', onclick: function () { edit(p); } }),
        el('button', { type: 'button', className: 'ghost danger', textContent: '지우기', onclick: function () { removeFile(p.path, '"' + (p.data.title || slug) + '" 글을 홈페이지에서 지울까요? 되돌릴 수 없습니다.', loadPosts); } })
      ]);
    }));
  }
  async function removeFile(path, msg, after) {
    if (needLink() || !await ask(msg, '지우기')) return;
    try { await commit([{ path: path, del: true }], 'Remove ' + path); toast('지웠습니다. 1~2분 뒤 홈페이지에서 사라집니다.'); after(); }
    catch (e) { toast(why(e)); }
  }
  function slugify(s) {
    s = s.normalize('NFKD').toLowerCase().replace(/['’]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s.length > 70 ? s.slice(0, 70).replace(/-[^-]*$/, '') : s;
  }
  function open(p) {
    P = p;
    $('p-title').value = p.title; $('p-desc').value = p.desc; $('p-topic').value = p.topic; $('p-date').value = p.date; $('p-slug').value = p.slug; $('p-body').value = p.body;
    $('p-slug').readOnly = !!p.orig;
    $('slughint').textContent = p.orig ? '이미 공유된 링크가 끊기지 않도록 올린 글의 주소는 바꾸지 않습니다.' : '제목을 쓰면 자동으로 만들어집니다.';
    $('edtitle').textContent = p.orig ? '글 고치기' : '새 글'; $('publish').textContent = p.orig ? '고친 내용 올리기' : '홈페이지에 올리기';
    $('perr').textContent = ''; $('bloglist').hidden = true; $('editor').hidden = false; preview(); window.scrollTo(0, 0);
  }
  async function fresh() {
    if (store.get(DRAFT) && !await ask('쓰다 만 글이 있습니다. 새로 쓰면 그 글은 사라집니다.', '새로 쓰기')) return;
    store.del(DRAFT); open({ title: '', desc: '', topic: '', date: today(), slug: '', body: '', cover: '', imgs: {}, auto: true, orig: '' });
  }
  async function edit(p) {
    if (store.get(DRAFT) && !await ask('쓰다 만 글이 있습니다. 다른 글을 고치면 그 글은 사라집니다.', '계속하기')) return;
    store.del(DRAFT);
    open({ title: p.data.title || '', desc: p.data.description || '', topic: p.data.topic || '', date: p.name.slice(0, 10), slug: p.name.slice(11, -3), cover: p.data.image || '', imgs: {}, auto: false, orig: p.path, data: p.data,
      body: p.body.trim().replace(/^\{% raw %\}\n?|\n?\{% endraw %\}$/g, '').trim() });
  }
  $('newpost').onclick = fresh;
  $('resume').onclick = function () { try { open(JSON.parse(store.get(DRAFT))); } catch (e) { store.del(DRAFT); loadPosts(); } };
  $('back').onclick = function () { $('editor').hidden = true; $('bloglist').hidden = false; loadPosts(); };

  function src(u) { return P.imgs[u] ? 'data:image/jpeg;base64,' + P.imgs[u] : /^\/assets\/blog\//.test(u) ? 'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + u : u; }
  function preview() {
    $('v-title').textContent = P.title || '제목'; $('v-desc').textContent = P.desc; $('desccnt').textContent = P.desc.length;
    ['v-cover', 'coverimg'].forEach(function (i) { $(i).hidden = !P.cover; if (P.cover) $(i).src = src(P.cover); }); $('coverdel').hidden = !P.cover;
    var doc = new DOMParser().parseFromString(marked.parse(P.body), 'text/html');
    doc.querySelectorAll('script,style,iframe,form,object,embed').forEach(function (n) { n.remove(); });
    doc.querySelectorAll('img').forEach(function (n) { n.setAttribute('src', src(n.getAttribute('src'))); });
    doc.querySelectorAll('a').forEach(function (n) { n.target = '_blank'; n.rel = 'noopener'; });
    $('v-body').replaceChildren.apply($('v-body'), [].slice.call(doc.body.childNodes));
  }
  var saveTimer;
  function changed() {
    P.title = $('p-title').value; P.desc = $('p-desc').value.replace(/\s*\n\s*/g, ' '); P.topic = $('p-topic').value; P.date = $('p-date').value; P.body = $('p-body').value;
    if (P.auto) $('p-slug').value = slugify(P.title);
    P.slug = $('p-slug').value; preview();
    clearTimeout(saveTimer); saveTimer = setTimeout(function () {
      if (!P || (!P.title && !P.body)) return;
      if (!store.set(DRAFT, JSON.stringify(P))) store.set(DRAFT, JSON.stringify(Object.assign({}, P, { imgs: {} })));
    }, 500);
  }
  ['p-title', 'p-desc', 'p-topic', 'p-date', 'p-body'].forEach(function (i) { $(i).addEventListener('input', changed); });
  $('p-slug').addEventListener('input', function () { P.auto = !this.value; changed(); });
  $('p-slug').addEventListener('blur', function () { if (!P.orig) { this.value = slugify(this.value); changed(); } });

  function put(text, a, b) { // 실행 취소(Ctrl+Z)가 되도록 넣기
    var t = $('p-body'); t.focus();
    if (!document.execCommand('insertText', false, text)) { t.setRangeText(text, t.selectionStart, t.selectionEnd, 'end'); changed(); }
    if (a != null) { var end = t.selectionEnd - text.length; t.setSelectionRange(end + a, end + b); }
  }
  document.querySelectorAll('[data-md]').forEach(function (btn) {
    btn.onclick = function () {
      var t = $('p-body'), k = btn.dataset.md, s = t.selectionStart, e = t.selectionEnd, v = t.value;
      if (k === 'b') { var x = v.slice(s, e) || 'bold text'; put('**' + x + '**', 2, 2 + x.length); return; }
      if (k === 'a') { var y = v.slice(s, e) || 'link text'; put('[' + y + '](https://)', y.length + 3, y.length + 11); return; }
      s = v.lastIndexOf('\n', s - 1) + 1; e = v.indexOf('\n', e); if (e < 0) e = v.length;
      t.setSelectionRange(s, e);
      var n = 0, lines = v.slice(s, e).split('\n').map(function (l) {
        l = l.replace(/^(#{1,6} |[-*] |\d+\. |> )/, '');
        return { h2: '## ', ul: '- ', ol: (++n) + '. ', q: '> ' }[k] + l;
      }).join('\n');
      var before = s > 0 && v.slice(0, s).slice(-2) !== '\n\n' ? '\n' : '', after = e < v.length && v.slice(e, e + 2) !== '\n\n' ? '\n' : '';
      put(before + lines + after); t.setSelectionRange(t.selectionEnd - after.length, t.selectionEnd - after.length);
    };
  });

  /* Word, 채팅창 등에서 붙여 넣을 때 서식 유지 */
  function toMd(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    function inline(n) {
      var o = '';
      n.childNodes.forEach(function (c) {
        if (c.nodeType === 3) { o += c.data.replace(/\s+/g, ' '); return; }
        if (c.nodeType !== 1) return;
        var g = c.tagName, i = /^(STYLE|SCRIPT|SVG|BUTTON)$/i.test(g) ? '' : inline(c), w = c.style && c.style.fontWeight;
        if (g === 'BR') o += '  \n';
        else if (!i.trim()) o += i;
        else if (g === 'A' && /^https?:|^mailto:/.test(c.getAttribute('href') || '')) o += '[' + i.trim() + '](' + c.getAttribute('href') + ')';
        else if (g === 'STRONG' || g === 'B' && w !== 'normal' || g === 'SPAN' && (w === 'bold' || +w >= 600)) o += i.replace(/^(\s*)([\s\S]*?)(\s*)$/, '$1**$2**$3');
        else o += i;
      });
      return o;
    }
    var out = [];
    function lst(n, d) {
      var k = 0, r = [];
      [].forEach.call(n.children, function (li) {
        if (li.tagName === 'UL' || li.tagName === 'OL') { r.push(lst(li, d + 1)); return; }
        if (li.tagName !== 'LI') return;
        var copy = li.cloneNode(true), sub = [].slice.call(li.querySelectorAll(':scope > ul,:scope > ol'));
        copy.querySelectorAll('ul,ol').forEach(function (x) { x.remove(); });
        r.push('   '.repeat(d) + (n.tagName === 'OL' ? (++k) + '. ' : '- ') + inline(copy).trim());
        sub.forEach(function (x) { r.push(lst(x, d + 1)); });
      });
      return r.join('\n');
    }
    function walk(n) {
      var buf = '';
      function flush() { if (buf.trim()) out.push(buf.trim()); buf = ''; }
      n.childNodes.forEach(function (c) {
        var g = c.nodeType === 1 ? c.tagName : '';
        if (/^H[1-6]$/.test(g)) { flush(); var h = inline(c).replace(/\*\*/g, '').trim(); if (h) out.push((g < 'H3' ? '## ' : '### ') + h); }
        else if (g === 'UL' || g === 'OL') { flush(); out.push(lst(c, 0)); }
        else if (g === 'P' && /MsoListParagraph/.test(c.className)) {
          flush(); var it = inline(c).trim().replace(/\*\*(\s*)\*\*/g, '$1'), num = /^(\d+)[.)]\s*/.exec(it);
          it = num ? num[1] + '. ' + it.slice(num[0].length) : '- ' + it.replace(/^[·•§o\-]\s+/, '');
          if ((num ? /^\d+\. / : /^- /).test(out[out.length - 1] || '')) out[out.length - 1] += '\n' + it; else out.push(it);
        }
        else if (g === 'P') { flush(); var p = inline(c).trim(); if (p) out.push(p); }
        else if (g === 'BLOCKQUOTE') { flush(); out.push(inline(c).trim().replace(/^/gm, '> ')); }
        else if (g === 'TABLE') {
          flush(); var rows = [].map.call(c.rows, function (r) { return '| ' + [].map.call(r.cells, function (x) { return inline(x).trim().replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|'); }).join(' | ') + ' |'; });
          if (rows.length) { rows.splice(1, 0, '|' + ' --- |'.repeat(c.rows[0].cells.length)); out.push(rows.join('\n')); }
        }
        else if (g === 'HR') { flush(); out.push('---'); }
        else if (/^(STYLE|SCRIPT|META|LINK|TITLE)$/.test(g)) return;
        else if (g && c.querySelector('p,h1,h2,h3,h4,ul,ol,table,div,blockquote')) { flush(); walk(c); }
        else if (/^(DIV|SECTION|ARTICLE)$/.test(g)) { flush(); var t = inline(c).trim(); if (t) out.push(t); }
        else if (g) { var w = document.createElement('div'); w.append(c.cloneNode(true)); buf += inline(w); }
        else if (c.nodeType === 3) buf += c.data.replace(/\s+/g, ' ');
      });
      flush();
    }
    walk(doc.body);
    return out.join('\n\n');
  }
  $('p-body').addEventListener('paste', function (e) {
    var h = e.clipboardData.getData('text/html');
    if (!/<(h[1-6]|strong|b|ul|ol|table|a|blockquote)[\s>]|MsoListParagraph/i.test(h)) return;
    if (/^(#{1,4} |[-*] |\*\*)/m.test(e.clipboardData.getData('text/plain'))) return; // 이미 마크다운인 글은 그대로
    e.preventDefault(); put(toMd(h));
  });

  /* 사진: 가로 1600px 안쪽으로 줄여서 글과 함께 올립니다 */
  async function shrink(file) {
    var bmp = await createImageBitmap(file), k = Math.min(1, 1600 / bmp.width), c = el('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85).split(',')[1];
  }
  async function addImg(input) {
    var f = input.files[0]; input.value = ''; if (!f) return '';
    try { var b = await shrink(f), path = '/assets/blog/' + today().replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 8) + '.jpg'; P.imgs[path] = b; return path; }
    catch (e) { toast('이 사진은 열 수 없습니다. JPG나 PNG로 바꿔서 다시 골라 주세요.'); return ''; }
  }
  $('coverfile').onchange = async function () { var p = await addImg(this); if (p) { P.cover = p; changed(); } };
  $('coverdel').onclick = function () { P.cover = ''; changed(); };
  $('bodyfile').onchange = async function () { var p = await addImg(this); if (p) { var a = 'Describe the photo'; put('\n\n![' + a + '](' + p + ')\n\n', 4, 4 + a.length); changed(); } };

  $('publish').onclick = async function () {
    changed(); var b = this, err = $('perr'), label = b.textContent; err.textContent = '';
    var slug = P.orig ? P.slug : slugify(P.slug);
    if (!P.title.trim()) { err.textContent = '제목을 적어 주세요.'; $('p-title').focus(); return; }
    if (!P.desc.trim()) { err.textContent = '요약을 적어 주세요. 검색 결과에 보이는 문장입니다.'; $('p-desc').focus(); return; }
    if (!P.body.trim()) { err.textContent = '본문을 적어 주세요.'; $('p-body').focus(); return; }
    if (!P.date) { err.textContent = '날짜를 골라 주세요.'; $('p-date').focus(); return; }
    if (!slug) { err.textContent = '글 주소를 영문으로 적어 주세요. 예: hiring-an-interpreter-in-korea'; $('p-slug').focus(); return; }
    var lost = (P.body + ' (' + P.cover + ')').match(/\/assets\/blog\/[\w.-]+\.jpg/g) || [], old = P.orig ? JSON.stringify(cache) : '';
    lost = lost.filter(function (u) { return !P.imgs[u] && old.indexOf(u) < 0; });
    if (lost.length) { err.textContent = '사진 ' + lost.length + '장이 빠졌습니다. 해당 사진을 지우고 다시 넣어 주세요.'; return; }
    if (needLink()) return;
    b.disabled = true; b.textContent = '올리는 중';
    try {
      posts = await list('_posts');
      if (!P.orig && posts.some(function (p) { return p.name.slice(11, -3) === slug; })) { err.textContent = '같은 주소의 글이 이미 있습니다. 글 주소를 조금 바꿔 주세요.'; $('p-slug').focus(); return; }
      var body = P.body.trim().replace(/!\[Describe the photo\]/g, '![]');
      if (/\{\{|\{%/.test(body)) body = '{% raw %}\n' + body + '\n{% endraw %}';
      var d = Object.assign({}, P.data || {}, { title: P.title.trim(), description: P.desc.trim(), topic: P.topic.trim(), image: P.cover });
      if (P.orig) d.updated = today();
      var path = '_posts/' + P.date + '-' + slug + '.md', files = [{ path: path, text: front(d) + '\n' + body + '\n' }];
      if (P.orig && P.orig !== path) files.push({ path: P.orig, del: true });
      Object.keys(P.imgs).forEach(function (u) { if (P.cover === u || body.indexOf(u) >= 0) files.push({ path: u.slice(1), b64: P.imgs[u] }); });
      await commit(files, (P.orig ? 'Update post: ' : 'New post: ') + d.title);
      clearTimeout(saveTimer); store.del(DRAFT); P = null; $('back').click();
      toast('올렸습니다. 1~2분 뒤 홈페이지에 보입니다.', '/en/blog/' + slug + '/', '글 보기');
    } catch (e) { err.textContent = why(e); }
    finally { b.disabled = false; b.textContent = label; }
  };

  /* ---------- 후기 ---------- */
  var R = null; // 고치고 있는 후기
  function trLabels() {
    var ko = $('r-lang').value === 'ko';
    $('byenbox').hidden = !ko; $('trlab').textContent = ko ? '영문 번역' : '국문 번역';
    $('trhint').textContent = ko ? '적어 두면 영문 홈페이지에도 보입니다. 비워 두면 국문 홈페이지에만 보입니다.' : '비워 두면 국문 홈페이지에도 영어 원문이 보입니다.';
  }
  $('r-lang').onchange = trLabels;
  function fillReview(d, orig, head, sub) {
    R = orig; $('r-text').value = d.text || ''; $('r-lang').value = d.lang === 'en' ? 'en' : 'ko'; $('r-rating').value = String(Math.min(5, Math.max(1, +d.rating || 5)));
    $('r-name').value = d.name || ''; $('r-role').value = d.role || ''; $('r-service').value = d.service || ''; $('r-date').value = /^\d{4}-\d\d-\d\d$/.test(d.date) ? d.date : today();
    $('r-tr').value = (d.lang === 'en' ? d.text_ko : d.text_en) || ''; $('r-by').value = d.by_en || ''; trLabels(); $('rerr').textContent = '';
    if (head) $('rvh').textContent = head; if (sub) $('rvsub').textContent = sub;
    $('rpub').textContent = orig ? '고친 내용 올리기' : '홈페이지에 올리기';
  }
  async function loadReviews() {
    var ul = $('rvrows'), rs; ul.replaceChildren(el('li', { className: 'none', textContent: '불러오는 중' }));
    try { rs = await list('_reviews'); } catch (e) { ul.replaceChildren(el('li', { className: 'none', textContent: '목록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.' })); return; }
    if (!rs.length) { ul.replaceChildren(el('li', { className: 'none', textContent: '아직 없습니다. 첫 후기를 올리면 홈페이지 후기 칸에 "직접 받은 후기" 탭이 생깁니다.' })); return; }
    ul.replaceChildren.apply(ul, rs.map(function (r) {
      var d = r.data, t = String(d.text || '');
      return el('li', {}, [
        el('div', {}, [el('b', { textContent: d.name + (d.role ? ', ' + d.role : '') }), el('span', { textContent: d.date + ' · 별점 ' + d.rating + ' · ' + (t.length > 60 ? t.slice(0, 60) + '...' : t) })]),
        el('button', { type: 'button', className: 'ghost', textContent: '고치기', onclick: function () { fillReview(d, r.path, '후기 고치기', '오타나 표시 이름을 고치거나 번역을 더할 때 쓰세요.'); window.scrollTo(0, 0); } }),
        el('button', { type: 'button', className: 'ghost danger', textContent: '지우기', onclick: function () { removeFile(r.path, d.name + ' 님의 후기를 홈페이지에서 지울까요? 되돌릴 수 없습니다.', loadReviews); } })
      ]);
    }));
  }
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
  $('rpub').onclick = async function () {
    var b = this, err = $('rerr'), label = b.textContent, v = function (i) { return $(i).value.trim(); }; err.textContent = '';
    if (!v('r-text')) { err.textContent = '후기 내용을 적어 주세요.'; $('r-text').focus(); return; }
    if (!v('r-name')) { err.textContent = '표시할 이름을 적어 주세요.'; $('r-name').focus(); return; }
    if (needLink()) return;
    var d = { date: v('r-date') || today(), rating: +v('r-rating'), lang: v('r-lang'), name: v('r-name'), role: v('r-role'), service: v('r-service'), text: v('r-text') };
    d[d.lang === 'ko' ? 'text_en' : 'text_ko'] = v('r-tr'); if (d.lang === 'ko') d.by_en = v('r-by');
    var path = R || '_reviews/' + d.date + '-' + hash(d.name + d.text) + '.md';
    b.disabled = true; b.textContent = '올리는 중';
    try {
      if (!R && (await list('_reviews')).some(function (r) { return r.path === path; })) { err.textContent = '이미 올라가 있는 후기입니다.'; return; }
      await commit([{ path: path, text: front(d) }], (R ? 'Update' : 'Add') + ' client review ' + d.date);
      label = '홈페이지에 올리기'; fillReview({}, null, '후기 올리기'); history.replaceState(null, '', location.pathname); loadReviews();
      toast('올렸습니다. 1~2분 뒤 홈페이지에 보입니다.', d.lang === 'en' ? '/en/#testimonials' : '/#testimonials', '홈페이지 보기');
    } catch (e) { err.textContent = why(e); }
    finally { b.disabled = false; b.textContent = label; }
  };
  document.querySelectorAll('[data-copy]').forEach(function (b) {
    b.onclick = async function () { try { await navigator.clipboard.writeText(b.dataset.copy); toast('링크를 복사했습니다.'); } catch (e) { toast('복사가 막혀 있습니다. 주소를 길게 눌러 복사해 주세요.'); } };
  });

  /* 후기 알림 메일의 게시링크를 누르면 내용이 채워진 채로 열립니다 */
  async function unpack(s) {
    var b = Uint8Array.from(atob(s.slice(2).replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); });
    if (s[0] === 'z') b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    return JSON.parse(new TextDecoder().decode(b));
  }
  async function start() {
    var m = /^#review=([zj]\.[\w-]+)/.exec(location.hash);
    fillReview({}, null);
    if (m) {
      try { fillReview(await unpack(m[1]), null, '받은 후기 확인', '고객이 남긴 후기입니다. 읽어 보시고 그대로 올리시면 됩니다.'); }
      catch (e) { toast('링크가 잘려서 내용을 불러오지 못했습니다. 메일 내용을 복사해 넣어 주세요.'); }
      go('review');
    } else go('blog');
  }
  window.addEventListener('hashchange', start);
  showLink(); start();
})();
