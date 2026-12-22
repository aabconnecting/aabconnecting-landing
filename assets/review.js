/* 후기 작성 페이지: 입력 확인 → Formspree로 전송.
   메일에는 '게시링크'가 함께 들어가고, 누르면 관리 페이지에 후기가 채워진 채로 열립니다.
   연락처는 공개 내용이 아니므로 게시링크에 넣지 않습니다. */
(function () {
  var f = document.getElementById('rv'), M = window.RV, lang = f.dataset.lang;
  var $ = function (id) { return document.getElementById(id); };
  var val = function (n) { var e = f.elements[n]; return (e && e.value || '').trim(); };

  function paint() {
    var r = +val('rating');
    f.querySelectorAll('.stars label').forEach(function (l, i) { l.classList.toggle('on', i < r); });
    f.querySelectorAll('.pick label').forEach(function (l) { l.classList.toggle('on', l.querySelector('input').checked); });
  }
  function count() { $('cnt').textContent = f.elements.text.value.length.toLocaleString() + ' / 1,000'; }
  function setErr(id, msg) { $(id).querySelector('.err').textContent = msg || ''; }

  f.addEventListener('change', function (e) { paint(); var b = e.target.closest('.fld'); if (b && b.id) setErr(b.id); });
  f.addEventListener('input', function (e) { if (e.target.name === 'text') count(); });
  paint(); count();

  function b64(bytes) {
    var s = ''; bytes.forEach(function (b) { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function pack(obj) {
    var raw = new TextEncoder().encode(JSON.stringify(obj));
    try {
      var st = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return 'z.' + b64(new Uint8Array(await new Response(st).arrayBuffer()));
    } catch (e) { return 'j.' + b64(raw); }
  }

  f.addEventListener('submit', async function (e) {
    e.preventDefault();
    var bad = [];
    function need(id, ok, msg) { setErr(id, ok ? '' : msg); if (!ok) bad.push(id); }
    need('f-rating', !!val('rating'), M.e_rating);
    need('f-service', !!val('service'), M.e_service);
    need('f-text', val('text').length >= 10, M.e_text);
    need('f-name', !!val('name'), M.e_name);
    need('f-agree', f.elements.agree.checked, M.e_agree);
    if (bad.length) {
      $(bad[0]).scrollIntoView({ block: 'center' });
      $(bad[0]).querySelector('input,textarea').focus({ preventScroll: true });
      return;
    }
    var btn = f.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = M.sending; $('senderr').textContent = '';
    var d = new Date(), day = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    var pub = { date: day, rating: +val('rating'), lang: lang, name: val('name'), role: val('role'), service: val('service'), text: val('text') };
    var fd = new FormData();
    fd.append('_subject', '[홈페이지 후기] ' + pub.name + ' 님, 별점 ' + pub.rating + '점');
    fd.append('별점', pub.rating + '점');
    fd.append('서비스', pub.service);
    fd.append('후기', pub.text);
    fd.append('표시이름', pub.name);
    fd.append('회사직함', pub.role || '-');
    fd.append('연락처_비공개', val('contact') || '-');
    fd.append('게시동의', '동의함');
    fd.append('게시링크', 'https://aabconnecting.com/admin/#review=' + await pack(pub));
    fd.append('_gotcha', val('_gotcha'));
    try {
      var r = await fetch(f.action, { method: 'POST', body: fd, headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(r.status);
      f.hidden = true; $('done').hidden = false; $('done').focus();
      window.scrollTo(0, 0);
    } catch (err) {
      $('senderr').textContent = M.e_send;
      btn.disabled = false; btn.textContent = M.send;
    }
  });
})();
