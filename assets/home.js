/* 동계산 홈 — 13개국 환전 계산기 · 주요 환율 스트립 · 예시 카드 (2026-12-20)
   환율은 assets/rate.js가 open.er-api.com → @fawazahmed0/currency-api → 기본값 순서로 불러오고,
   모든 계산은 방문자의 브라우저 안에서만 이루어집니다. */
(function () {
  'use strict';

  var LOADER = window.DCRate;
  if (!LOADER) return;
  var CURR = LOADER.CURRENCIES || [];
  var BY = {};
  for (var i = 0; i < CURR.length; i++) BY[CURR[i].code] = CURR[i];
  if (!CURR.length) return;

  var nf = new Intl.NumberFormat('ko-KR');
  var NF = {};
  function nfd(d) {
    if (!NF[d]) NF[d] = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
    return NF[d];
  }
  function $(id) { return document.getElementById(id); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function num(v) {
    var n = parseFloat(String(v === null || v === undefined ? '' : v).replace(/,/g, ''));
    return isFinite(n) ? n : 0;
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  var DATA = null;
  var RATES = {};
  for (var k0 in LOADER.FALLBACK.rates) RATES[k0] = LOADER.FALLBACK.rates[k0];

  function rateOf(code) {
    var v = RATES[code];
    if (v > 0) return v;
    return BY[code] ? BY[code].fallback : 0;
  }
  function money(v, code) {
    if (!isFinite(v)) v = 0;
    return nfd(BY[code] ? BY[code].dec : 0).format(v);
  }
  function krw2(v) { return nfd(2).format(isFinite(v) ? v : 0); }
  function compact(v) {
    if (!isFinite(v) || v <= 0) return '0';
    if (v >= 100000000) return (Math.round(v / 10000000) / 10) + '억';
    if (v >= 10000) return (Math.round(v / 1000) / 10) + '만';
    return nf.format(Math.round(v));
  }
  function flagImg(c, cls) {
    return '<img' + (cls ? ' class="' + cls + '"' : '') + ' src="assets/flags/' + c.cc + '.png" alt="" ' +
      'width="24" height="16" loading="lazy" decoding="async">';
  }
  function fmtStamp(iso) {
    var t = iso ? Date.parse(iso) : NaN;
    if (!isFinite(t)) return '';
    var k = new Date(t + 9 * 3600 * 1000);
    var h = k.getUTCHours();
    return k.getUTCFullYear() + '. ' + (k.getUTCMonth() + 1) + '. ' + k.getUTCDate() + '. ' +
      (h < 12 ? '오전 ' : '오후 ') + (h % 12 === 0 ? 12 : h % 12) + ':' + p2(k.getUTCMinutes()) + ' KST';
  }
  function rateLabel() {
    if (!DATA) return '환율 조회 중';
    if (DATA.failed) return '환율 조회 실패 · 기본값';
    var stamp = fmtStamp(DATA.updatedAt) || (DATA.date ? String(DATA.date).replace(/-/g, '.') : '');
    return (LOADER.sourceDate(DATA) === LOADER.today() ? '오늘 환율' : '최근 제공 환율') + (stamp ? ' · ' + stamp : '');
  }

  /* ══ 홈 환전 계산기 ════════════════════════════════════════ */
  var S = { from: 'KRW', to: 'VND', amount: 100000 };

  function chipsFor(code) {
    if (code === 'KRW') return [[10000, '1만'], [100000, '10만'], [500000, '50만'], [1000000, '100만']];
    var r = rateOf(code);
    var base = 100000 / (r > 0 ? r : 1);
    var step = Math.pow(10, Math.max(0, String(Math.round(base)).length - 2));
    var v = Math.max(step, Math.round(base / step) * step);
    var mults = [0.5, 1, 3, 5], seen = {}, out = [];
    for (var i = 0; i < mults.length; i++) {
      var val = Math.round(v * mults[i]);
      if (val <= 0 || seen[val]) continue;
      seen[val] = 1;
      out.push([val, compact(val)]);
    }
    return out;
  }
  function paintChips() {
    var box = $('amountChips');
    if (!box) return;
    var list = chipsFor(S.from), html = '';
    for (var i = 0; i < list.length; i++) {
      html += '<button type="button" data-amt="' + list[i][0] + '"' +
        (Math.abs(S.amount - list[i][0]) < 1e-6 ? ' class="on"' : '') + '>' + list[i][1] + '</button>';
    }
    box.innerHTML = html;
  }
  function paintCur(which) {
    var c = BY[S[which]];
    if (!c) return;
    var f = $(which + 'Flag'), n = $(which + 'Name'), s = $(which + 'Sub');
    if (f) f.innerHTML = flagImg(c, 'big');
    if (n) n.textContent = c.name;
    if (s) s.textContent = c.code + ' · ' + c.unit;
  }
  function syncCalc() {
    var precision = Math.pow(10, BY[S.from].dec);
    S.amount = Math.round(S.amount * precision) / precision;
    paintCur('from');
    paintCur('to');
    $('amountUnit').textContent = S.from;
    $('amount').value = money(S.amount, S.from);
    paintChips();
    var favs = document.querySelectorAll('#favRow .fav');
    for (var i = 0; i < favs.length; i++) favs[i].classList.toggle('on', favs[i].dataset.cur === S.to);
  }

  /* 통화 선택 팝업 */
  function haystack(c) {
    return [c.code, c.name, c.unit].concat(c.keys || []).join(' ').toLowerCase().replace(/\s+/g, '');
  }
  function hit(c, q) { return !q || haystack(c).indexOf(q) >= 0; }
  function buildList(which) {
    var list = $(which + 'List'), html = '';
    for (var i = 0; i < CURR.length; i++) {
      var c = CURR[i];
      html += '<li role="presentation"><button type="button" role="option" aria-selected="' + (S[which] === c.code) +
        '" data-code="' + c.code + '"><span class="pf" aria-hidden="true">' + flagImg(c) + '</span>' +
        '<span class="pt"><b>' + esc(c.name) + '</b><small>' + c.code + ' · ' + esc(c.unit) + '</small></span>' +
        (S[which] === c.code ? '<span class="pk" aria-hidden="true">✓</span>' : '') +
        '</button></li>';
    }
    list.innerHTML = html;
  }
  function closePops() {
    ['from', 'to'].forEach(function (w) {
      var p = $(w + 'Pop'), b = $(w + 'Btn');
      if (p) p.hidden = true;
      if (b) b.setAttribute('aria-expanded', 'false');
    });
  }
  function filterList(which, qRaw) {
    var q = (qRaw || '').trim().toLowerCase().replace(/\s+/g, '');
    var items = $(which + 'List').querySelectorAll('button[data-code]');
    var shown = 0;
    for (var i = 0; i < items.length; i++) {
      var ok = hit(BY[items[i].dataset.code], q);
      items[i].parentNode.style.display = ok ? '' : 'none';
      if (ok) shown++;
    }
    var empty = $(which + 'List').querySelector('.cur-none');
    if (!shown && !empty) {
      var li = document.createElement('li');
      li.className = 'cur-none';
      li.textContent = '검색 결과가 없어요.';
      $(which + 'List').appendChild(li);
    } else if (empty) {
      empty.style.display = shown ? 'none' : '';
    }
  }
  function openPop(which) {
    var isOpen = !$(which + 'Pop').hidden;
    closePops();
    if (isOpen) return;
    buildList(which);
    $(which + 'Search').value = '';
    filterList(which, '');
    $(which + 'Pop').hidden = false;
    $(which + 'Btn').setAttribute('aria-expanded', 'true');
  }
  function setCurrency(which, code) {
    if (!BY[code]) return;
    var other = which === 'from' ? 'to' : 'from';
    if (S[other] === code) S[other] = S[which];
    S[which] = code;
    syncCalc();
    calc();
  }

  ['from', 'to'].forEach(function (which) {
    var btn = $(which + 'Btn');
    if (!btn) return;
    btn.addEventListener('click', function () { openPop(which); });
    $(which + 'Search').addEventListener('input', function () { filterList(which, this.value); });
    $(which + 'List').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('button[data-code]') : null;
      if (!b) return;
      setCurrency(which, b.dataset.code);
      closePops();
    });
  });
  document.addEventListener('click', function (ev) {
    if (!ev.target.closest || ev.target.closest('.cur-field')) return;
    closePops();
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') closePops();
  });

  var amtEl = $('amount');
  if (amtEl) {
    amtEl.addEventListener('input', function () {
      var previous = this.value;
      var before = previous.slice(0, this.selectionStart).replace(/,/g, '').length;
      var digits = previous.replace(/[^\d.]/g, '').split('.');
      var whole = digits.shift().replace(/^0+(?=\d)/, '').slice(0, 12);
      var decimals = BY[S.from].dec;
      var decimal = decimals && digits.length ? '.' + digits.join('').slice(0, decimals) : '';
      S.amount = num((whole || '0') + decimal);
      var shown = (whole || (decimal ? '0' : '')).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + decimal;
      if (shown !== previous) {
        this.value = shown;
        var pos = 0;
        while (pos < shown.length && before > 0) if (shown[pos++] !== ',') before--;
        this.setSelectionRange(pos, pos);
      }
      calc();
      paintChips();
    });
    amtEl.addEventListener('blur', function () {
      if (S.amount > 0) this.value = money(S.amount, S.from);
    });
  }
  var chipsEl = $('amountChips');
  if (chipsEl) chipsEl.addEventListener('click', function (ev) {
    var b = ev.target.closest ? ev.target.closest('button[data-amt]') : null;
    if (!b) return;
    S.amount = num(b.dataset.amt);
    $('amount').value = money(S.amount, S.from);
    calc();
    paintChips();
  });

  function toValue() {
    var fr = rateOf(S.from), tr = rateOf(S.to);
    if (!(tr > 0) || !(fr > 0)) return 0;
    return LOADER.convert(S.amount, fr, tr, 0, 0).net;
  }
  var swapEl = $('swapBtn');
  if (swapEl) swapEl.addEventListener('click', function () {
    var v = toValue();
    var tmp = S.from;
    S.from = S.to;
    S.to = tmp;
    var f = Math.pow(10, BY[S.from].dec);
    S.amount = Math.max(0, Math.round(v * f) / f);
    syncCalc();
    calc();
  });
  var favEl = $('favRow');
  if (favEl) favEl.addEventListener('click', function (ev) {
    var b = ev.target.closest ? ev.target.closest('.fav') : null;
    if (!b || S.to === b.dataset.cur) return;
    if (S.from === b.dataset.cur) S.from = S.to;
    S.to = b.dataset.cur;
    syncCalc();
    calc();
  });

  function calc() {
    var mpValue = $('mpValue');
    if (!mpValue) return;
    var from = BY[S.from], to = BY[S.to];
    var fr = rateOf(from.code), tr = rateOf(to.code);
    var amt = S.amount;
    $('amount').style.fontSize = $('amount').value.length > 10 ? '22px' : '';
    if (!(amt > 0) || !(fr > 0) || !(tr > 0)) {
      mpValue.innerHTML = '—';
      $('mpRows').innerHTML = '';
      $('mpNote').textContent = '금액을 넣으면 바로 계산돼요.';
      return;
    }
    var quote = LOADER.convert(amt, fr, tr, 0, 0);
    var net = quote.net;
    var rows = [];
    if (from.code === 'KRW') {
      rows.push(['적용 환율', to.per > 1
        ? to.per + ' ' + to.code + ' = ' + krw2(tr * to.per) + '원'
        : '1 ' + to.code + ' = ' + krw2(tr) + '원']);
      rows.push(['수수료', '없음 (0%)']);
      var eff = net > 0 ? amt * to.per / net : 0;
      rows.push([to.per + ' ' + to.code + '당 실효 환율', krw2(eff) + '원']);
      rows.push(['원화 1만 원당', money(net / amt * 10000, to.code) + ' ' + to.code]);
    } else {
      var cross = tr > 0 ? fr / tr : 0;
      var price = cross * from.per;
      rows.push(['적용 환율', from.per + ' ' + from.code + ' = ' +
        price.toLocaleString('ko-KR', { maximumSignificantDigits: 6 }) + ' ' + to.code]);
      rows.push(['원화로 환산', nf.format(Math.round(net * tr)) + '원']);
      rows.push(['원화 1만 원어치', money(fr > 0 ? 10000 / fr : 0, from.code) + ' ' + from.code]);
    }
    mpValue.classList.toggle('long', money(net, to.code).length > 12);
    mpValue.innerHTML = money(net, to.code) + '<span class="mp-code">' + to.code + '</span>';
    var html = '';
    for (var i = 0; i < rows.length; i++) {
      html += '<div><span>' + esc(rows[i][0]) + '</span><b>' + esc(rows[i][1]) + '</b></div>';
    }
    $('mpRows').innerHTML = html;
    $('mpNote').textContent = (DATA && DATA.failed)
      ? '환율을 불러오지 못해 기본값으로 계산했습니다.'
      : rateLabel();
  }

  /* ══ 주요 환율 스트립 · 예시 카드 ══════════════════════════ */
  var stripRows = document.querySelectorAll('#idxRates .fxs-row');
  function meta(code) {
    for (var i = 0; i < CURR.length; i++) if (CURR[i].code === code) return CURR[i];
    return null;
  }

  function applyData(r) {
    DATA = r;
    RATES = {};
    for (var k in r.rates) if (Object.prototype.hasOwnProperty.call(r.rates, k)) RATES[k] = r.rates[k];

    for (var i = 0; i < stripRows.length; i++) {
      var code = stripRows[i].dataset.cur;
      var c = meta(code);
      if (!c) continue;
      var v = r.rates[code] > 0 ? r.rates[code] : c.fallback;
      var per = v * c.per;
      var per10k = 10000 / v;
      stripRows[i].querySelector('.fxs-n small').textContent = c.per + ' ' + code;
      stripRows[i].querySelector('.fxs-v b').textContent = krw2(per) + '원';
      stripRows[i].querySelector('.fxs-v small').textContent = '1만 원 → ' +
        (per10k >= 1000 ? nf.format(Math.round(per10k)) : nf.format(Math.round(per10k * 100) / 100)) + c.unit;
    }

    var rate = r.rates.VND > 0 ? r.rates.VND : (BY.VND ? BY.VND.fallback : 0);
    if (rate > 0) {
      var example = LOADER.convert(500000, 1, rate, 5, 0);
      var preview = document.querySelector('.hero-visual .preview');
      if (preview && $('previewNet')) {
        $('previewNet').textContent = nf.format(Math.round(example.net));
        preview.querySelector('.sub').textContent = '500,000원 · 100동당 ' + krw2(rate * 100) +
          '원 · ' + (r.failed ? '기본값 예시' : LOADER.sourceDate(r) + ' 기준');
        preview.querySelector('.rows b').textContent = krw2(500000 * 100 / example.net) + '원';
        document.querySelectorAll('.fee-example').forEach(function (el) {
          el.textContent = nf.format(Math.round(example.raw - example.net));
        });
        preview.querySelector('.preview-foot b').textContent =
          nf.format(Math.round(LOADER.convert(500000, 1, rate, 1.5, 0).net)) + '동';
      }
    }

    var note = $('idxRatesNote');
    if (note) note.textContent = r.failed
      ? '환율을 불러오지 못해 기본값으로 표시합니다.'
      : '시장 기준 환율 · ' + (r.label || '하루 단위 갱신') + ' · 은행·환전소 고시와는 수수료만큼 차이가 있습니다.';

    calc();
  }

  /* 시작 */
  if ($('amount')) {
    syncCalc();
    calc();
  }
  LOADER.load(applyData);
})();
