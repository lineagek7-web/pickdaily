/* 동계산 — 오늘 기준 환율 로더 (2026-12-12)
   순서: open.er-api.com → jsdelivr @fawazahmed0/currency-api → 기본값.
   성공값은 6시간 동안 localStorage에 저장해 방문마다 요청하지 않습니다.
   브라우저 안에서만 동작하고 어떤 값도 서버로 보내지 않습니다. */
(function () {
  'use strict';

  var CACHE_KEY = 'dc_rate_v2';
  var TTL = 6 * 60 * 60 * 1000;              // 6시간
  var ER_URL = 'https://open.er-api.com/v6/latest/KRW';
  var FAW_URL = 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/krw.json';

  /* 모두 실패했을 때 쓰는 안전한 기본값 (100동 ≈ 5.62원) */
  var FALLBACK = { krwPer100Vnd: 5.62, vndPerUsd: 26500, label: '기본값', live: false, failed: true };

  var result = null;        // 확정된 환율
  var waiting = [];         // 콜백 대기열
  var running = false;

  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* 합리적인 범위인지 확인 — 비정상 응답은 버립니다 */
  function sane(r) {
    return !!r && typeof r.krwPer100Vnd === 'number' && typeof r.vndPerUsd === 'number' &&
      r.krwPer100Vnd >= 3 && r.krwPer100Vnd <= 9 &&
      r.vndPerUsd >= 15000 && r.vndPerUsd <= 45000;
  }

  /* UTC 문자열 → 한국 시간 표기 (12월 12일 09:02) */
  function kstLabel(iso) {
    var t = iso ? Date.parse(iso) : Date.now();
    if (!isFinite(t)) return '';
    var d = new Date(t + 9 * 3600 * 1000);
    return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 ' +
      pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  }

  function req(url, ms) {
    return new Promise(function (resolve) {
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.timeout = ms || 7000;
        xhr.onload = function () {
          if (xhr.status >= 200 && xhr.status < 300) {
            try { resolve(JSON.parse(xhr.responseText)); return; } catch (e) { /* noop */ }
          }
          resolve(null);
        };
        xhr.onerror = function () { resolve(null); };
        xhr.ontimeout = function () { resolve(null); };
        xhr.onabort = function () { resolve(null); };
        xhr.send();
      } catch (e) { resolve(null); }
    });
  }

  function fromEr(d) {
    var v = d && d.rates ? num(d.rates.VND) : 0;
    var u = d && d.rates ? num(d.rates.USD) : 0;
    if (!v || !u) return null;
    var r = {
      krwPer100Vnd: 100 / v,
      vndPerUsd: v / u,
      live: true,
      failed: false,
      label: 'exchangerate-api · ' + kstLabel(d.time_last_update_utc) + ' 갱신'
    };
    return sane(r) ? r : null;
  }

  function fromFawaz(d) {
    var k = d && d.krw ? d.krw : null;
    if (!k) return null;
    var v = num(k.vnd), u = num(k.usd);
    if (!v || !u) return null;
    var r = {
      krwPer100Vnd: 100 / v,
      vndPerUsd: v / u,
      live: true,
      failed: false,
      label: 'currency-api · ' + (d.date ? String(d.date).replace(/-/g, '.') : '오늘') + ' 기준'
    };
    return sane(r) ? r : null;
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.t || (Date.now() - o.t) > TTL) return null;
      return sane(o.rate) ? o.rate : null;
    } catch (e) { return null; }
  }

  function writeCache(r) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), rate: r })); } catch (e) { /* noop */ }
  }

  function fire(r) {
    if (result) return;
    result = r;
    var list = waiting.slice();
    waiting = [];
    for (var i = 0; i < list.length; i++) {
      try { list[i](r); } catch (e) { /* noop */ }
    }
  }

  function load(cb) {
    if (typeof cb !== 'function') cb = function () {};
    if (result) { cb(result); return; }
    waiting.push(cb);
    if (running) return;
    running = true;

    var cached = readCache();
    if (cached) { fire(cached); return; }

    req(ER_URL, 7000)
      .then(function (d) {
        var r = fromEr(d);
        if (r) return r;
        return req(FAW_URL, 7000);
      })
      .then(function (x) {
        if (x && typeof x.krwPer100Vnd === 'number') return x;   // 이미 환율
        var r = fromFawaz(x);
        return sane(r) ? r : null;
      })
      .then(function (r) {
        if (r) { writeCache(r); fire(r); }
        else fire(FALLBACK);
      })
      .catch(function () { fire(FALLBACK); });
  }

  window.DCRate = {
    FALLBACK: FALLBACK,
    load: load,
    /* 원화 ↔ 동 환산 도우미 */
    toKrw: function (vnd, r) {
      var rate = (r || result || FALLBACK).krwPer100Vnd;
      return num(vnd) * rate / 100;
    },
    toVnd: function (krw, r) {
      var rate = (r || result || FALLBACK).krwPer100Vnd;
      return rate > 0 ? num(krw) * 100 / rate : 0;
    }
  };
})();
