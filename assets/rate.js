/* 동계산 — 오늘 기준 환율 로더 (2026-12-13 다국가 확장)
   순서: open.er-api.com → jsdelivr @fawazahmed0/currency-api → 기본값.
   성공값은 6시간 동안 localStorage에 저장해 방문마다 요청하지 않습니다.
   브라우저 안에서만 동작하고 어떤 값도 서버로 보내지 않습니다.
   rates 값은 모두 "그 통화 1단위 = 몇 원" 입니다. (KRW 기준) */
(function () {
  'use strict';

  var CACHE_KEY = 'dc_rate_v4';
  var TTL = 6 * 60 * 60 * 1000;              // 6시간
  var ER_URL = 'https://open.er-api.com/v6/latest/KRW';
  var FAW_URL = 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/krw.json';

  /* 계산기·환율표에 쓰는 나라 목록. per = 환율을 보여줄 때 쓰는 단위(100엔, 100동 …) */
  var CURRENCIES = [
    { code:'KRW', name:'대한민국', cc:'kr', unit:'원',   flag:'🇰🇷', per:1,   dec:0, fallback:1,
      keys:['대한민국','한국','원','krw','korea','won','서울'] },
    { code:'USD', name:'미국', cc:'us',     unit:'달러', flag:'🇺🇸', per:1,   dec:2, fallback:1324.50,
      keys:['미국','달러','usd','usa','america','미국달러'] },
    { code:'JPY', name:'일본', cc:'jp',     unit:'엔',   flag:'🇯🇵', per:100, dec:0, fallback:8.22,
      keys:['일본','엔','엔화','jpy','japan','도쿄','오사카','후쿠오카'] },
    { code:'VND', name:'베트남', cc:'vn',   unit:'동',   flag:'🇻🇳', per:100, dec:0, fallback:0.05088,
      keys:['베트남','동','vnd','vietnam','하노이','호치민','다낭','나트랑'] },
    { code:'THB', name:'태국', cc:'th',     unit:'바트', flag:'🇹🇭', per:1,   dec:2, fallback:39.03,
      keys:['태국','바트','thb','thailand','방콕','치앙마이','푸켓'] },
    { code:'CNY', name:'중국', cc:'cn',     unit:'위안', flag:'🇨🇳', per:1,   dec:2, fallback:198.97,
      keys:['중국','위안','cny','china','상하이','베이징','칭다오'] },
    { code:'TWD', name:'대만', cc:'tw',     unit:'달러', flag:'🇹🇼', per:1,   dec:0, fallback:40.08,
      keys:['대만','타이완','twd','taiwan','타이베이','가오슝'] },
    { code:'EUR', name:'프랑스', cc:'fr', unit:'유로', flag:'🇫🇷', per:1, dec:2, fallback:1432.66,
      keys:['프랑스','유럽','유로','eur','독일','이탈리아','스페인','파리','로마','네덜란드','euro'] },
    { code:'GBP', name:'영국', cc:'gb',     unit:'파운드', flag:'🇬🇧', per:1, dec:2, fallback:1715.27,
      keys:['영국','파운드','gbp','uk','런던','잉글랜드'] },
    { code:'PHP', name:'필리핀', cc:'ph',   unit:'페소', flag:'🇵🇭', per:1,   dec:2, fallback:20.67,
      keys:['필리핀','페소','php','philippines','세부','보라카이','마닐라'] },
    { code:'SGD', name:'싱가포르', cc:'sg', unit:'달러', flag:'🇸🇬', per:1,   dec:2, fallback:1022.49,
      keys:['싱가포르','싱가폴','sgd','singapore'] },
    { code:'HKD', name:'홍콩', cc:'hk',     unit:'달러', flag:'🇭🇰', per:1,   dec:2, fallback:169.23,
      keys:['홍콩','hkd','hongkong','hong kong'] },
    { code:'IDR', name:'인도네시아', cc:'id', unit:'루피아', flag:'🇮🇩', per:100, dec:0, fallback:0.07198,
      keys:['인도네시아','루피아','idr','indonesia','발리','자카르타'] },
    { code:'AUD', name:'호주', cc:'au',     unit:'달러', flag:'🇦🇺', per:1,   dec:2, fallback:865.05,
      keys:['호주','aud','australia','시드니','멜버른'] }
  ];

  /* 비정상 응답을 거르는 범위 — 원/1단위 */
  var RANGE = {
    USD: [700, 2500],  JPY: [4, 20],    VND: [0.02, 0.15], THB: [20, 80],
    CNY: [100, 400],   TWD: [20, 80],   EUR: [900, 2200],  GBP: [1100, 2600],
    PHP: [10, 45],     SGD: [600, 1600], HKD: [80, 300],   IDR: [0.03, 0.2],
    AUD: [500, 1400]
  };

  var byCode = {};
  for (var ci = 0; ci < CURRENCIES.length; ci++) byCode[CURRENCIES[ci].code] = CURRENCIES[ci];

  var FALLBACK_RATES = {};
  for (var ci2 = 0; ci2 < CURRENCIES.length; ci2++) FALLBACK_RATES[CURRENCIES[ci2].code] = CURRENCIES[ci2].fallback;

  var result = null;        // 확정된 데이터
  var waiting = [];         // 콜백 대기열
  var running = false;

  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function plausible(code, v) {
    if (!(v > 0)) return false;
    var r = RANGE[code];
    if (!r) return true;
    return v >= r[0] && v <= r[1];
  }

  /* 모든 통화를 원화 기준으로 뒤집고, 범위를 벗어난 값은 버립니다 */
  function pack(perKrw, label, date, updatedAt) {
    if (!perKrw) return null;
    var rates = { KRW: 1 }, got = 0, need = CURRENCIES.length - 1;
    for (var i = 0; i < CURRENCIES.length; i++) {
      var c = CURRENCIES[i];
      if (c.code === 'KRW') continue;
      var v = 1 / num(perKrw[c.code] || perKrw[c.code.toLowerCase()]);
      if (plausible(c.code, v)) { rates[c.code] = v; got++; }
    }
    if (got !== need) return null;
    var r = {
      base: 'KRW',
      rates: rates,
      live: true,
      failed: false,
      label: label,
      date: date || null,
      updatedAt: updatedAt || null
    };
    return withDerived(r);
  }

  function withDerived(r) {
    var vnd = r.rates.VND || FALLBACK_RATES.VND;
    var usd = r.rates.USD || FALLBACK_RATES.USD;
    r.krwPer100Vnd = vnd * 100;
    r.vndPerUsd = usd / vnd;
    return r;
  }

  /* UTC 문자열 → 한국 시간 표기 (12월 12일 오전 9:02) */
  function kstLabel(iso) {
    var t = iso ? Date.parse(iso) : Date.now();
    if (!isFinite(t)) return '';
    var d = new Date(t + 9 * 3600 * 1000);
    var h = d.getUTCHours();
    return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 ' +
      (h < 12 ? '오전 ' : '오후 ') + pad(h % 12 === 0 ? 12 : h % 12) + ':' + pad(d.getUTCMinutes());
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
    if (!d || !d.rates || d.base_code !== 'KRW' || !Number.isFinite(Date.parse(d.time_last_update_utc))) return null;
    return pack(d.rates, 'exchangerate-api · ' + kstLabel(d.time_last_update_utc) + ' 갱신',
      d.time_last_update_utc ? String(d.time_last_update_utc).slice(0, 16) : null,
      d.time_last_update_utc || null);
  }

  function fromFawaz(d) {
    var k = d && d.krw ? d.krw : null;
    if (!k || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return null;
    return pack(k, 'currency-api · ' + (d.date ? String(d.date).replace(/-/g, '.') : '오늘') + ' 기준',
      d.date || null, null);
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.t || (Date.now() - o.t) > TTL) return null;
      if (!o.rate || !o.rate.rates || !o.rate.live || o.t > Date.now()) return null;
      if (!CURRENCIES.every(function(c){ return plausible(c.code, o.rate.rates[c.code]); })) return null;
      if (dayKey(o.t) !== dayKey(Date.now())) return null;
      return withDerived(o.rate);
    } catch (e) { return null; }
  }

  function writeCache(r) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), rate: r })); } catch (e) { /* noop */ }
  }

  var FALLBACK = {
    base: 'KRW', rates: FALLBACK_RATES, live: false, failed: true,
    label: '기본값', date: null, updatedAt: null
  };
  withDerived(FALLBACK);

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
        if (r) { finish(r); return; }
        req(FAW_URL, 7000).then(function (x) {
          finish(fromFawaz(x) || FALLBACK);
        });
      })
      .catch(function () { finish(FALLBACK); });

    function finish(r) {
      if (r && r.live) writeCache(r);
      fire(r || FALLBACK);
    }
  }

  // Source timestamps are UTC. A date-only quote already has a publication day.
  function dayKey(ms) { return new Date(ms + 9 * 3600000).toISOString().slice(0, 10); }
  function sourceDate(r) {
    if (!r || r.failed) return '';
    return r.updatedAt ? dayKey(Date.parse(r.updatedAt)) : r.date;
  }

  // Percentage taken out of the original amount, after fee discount.
  function convert(amount, fromRate, toRate, fee, discount) {
    var pct = fee * (100 - discount) / 100;
    var raw = amount * fromRate / toRate;
    return { raw: raw, pct: pct, net: raw * (100 - pct) / 100 };
  }

  window.DCRate = {
    sourceDate: sourceDate,
    today: function(){ return dayKey(Date.now()); },
    convert: convert,
    CURRENCIES: CURRENCIES,
    FALLBACK: FALLBACK,
    load: load,
    rate: function (code) {
      var r = result || FALLBACK;
      var v = r.rates[code];
      return v > 0 ? v : (byCode[code] ? byCode[code].fallback : 0);
    },
    /* 원화 → 통화, 통화 → 원화 */
    toKrw: function (local, code, r) {
      var d = r || result || FALLBACK;
      var v = d.rates[code || 'VND'];
      if (!(v > 0)) v = byCode[code || 'VND'] ? byCode[code || 'VND'].fallback : 0;
      return num(local) * v;
    },
    toLocal: function (krw, code, r) {
      var d = r || result || FALLBACK;
      var v = d.rates[code || 'VND'];
      if (!(v > 0)) v = byCode[code || 'VND'] ? byCode[code || 'VND'].fallback : 0;
      return v > 0 ? num(krw) / v : 0;
    },
    toVnd: function (krw, r) {
      return window.DCRate.toLocal(krw, 'VND', r);
    }
  };
})();
