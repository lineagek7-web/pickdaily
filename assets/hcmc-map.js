/* 동계산 — 호치민 로컬 지도 (hcmc-map.html)
   데이터: assets/hcmc-places.json · 지도: Leaflet + OpenStreetMap 무료 타일(실패 시 Esri World Street Map으로 전환)
   환율: assets/rate.js(DCRate) — 동→원 병기용. 모든 계산은 브라우저 안에서만 합니다. */
(function () {
  'use strict';

  var DATA_URL = 'assets/hcmc-places.json';
  var CAT = {
    '맛집': { c: '#C9573A', soft: '#FBEAE3' },
    '카페': { c: '#8C6226', soft: '#F8EFDD' },
    '환전': { c: '#2A6C99', soft: '#E4F0F8' },
    '스파': { c: '#6E55A3', soft: '#EEE9F8' }
  };
  var CAT_ORDER = ['전체', '맛집', '카페', '환전', '스파'];

  var el = {
    chips: document.getElementById('hmChips'),
    search: document.getElementById('hmSearch'),
    clear: document.getElementById('hmClear'),
    list: document.getElementById('hmList'),
    empty: document.getElementById('hmEmpty'),
    count: document.getElementById('hmCount'),
    listCount: document.getElementById('hmListCount'),
    rateNote: document.getElementById('hmRateNote'),
    map: document.getElementById('hmMap')
  };
  if (!el.list) return;

  var state = {
    data: null,
    places: [],
    byId: {},
    hay: {},
    cat: '전체',
    q: '',
    map: null,
    layers: {},
    markers: {},
    cards: {},
    active: null,
    loading: true,
    error: null
  };

  /* ── 유틸 ─────────────────────────────────────────── */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function fmtNum(n) { return Number(n).toLocaleString('ko-KR'); }
  function colorOf(cat) { return CAT[cat] || { c: '#0E9C6B', soft: '#E7F6EE' }; }

  function haystack(p) {
    return norm([
      p.name, p.subname, p.short_name, p.category, p.google_category, p.district,
      p.address, p.line, p.tip, p.keywords, p.hours, p.price_range
    ].filter(Boolean).join(' '));
  }

  function matches(p) {
    if (state.cat !== '전체' && p.category !== state.cat) return false;
    if (!state.q) return true;
    var h = state.hay[p.id] || '';
    var toks = norm(state.q).split(' ').filter(Boolean);
    for (var i = 0; i < toks.length; i++) {
      if (h.indexOf(toks[i]) === -1) return false;
    }
    return true;
  }

  /* ── 마크업 ───────────────────────────────────────── */
  function mediaHTML(p) {
    var c = colorOf(p.category);
    if (!p.photos || !p.photos.length) {
      return '<div class="hm-media hm-noimg" aria-hidden="true">' +
        '<span class="hm-num" style="--c:' + c.c + '">No.' + String(p.no).padStart(2, '0') + '</span>' +
        '<span class="hm-big">' + String(p.no).padStart(2, '0') + '</span>' +
        '<span class="hm-cat-label">' + esc(p.category) + (p.google_category && p.google_category !== p.category ? ' · ' + esc(p.google_category) : '') + '</span>' +
        '</div>';
    }
    var n = p.photos.length;
    var imgs = p.photos.map(function (ph, i) {
      return '<img src="' + esc(ph.src) + '" alt="' + esc(ph.alt || p.name) + '"' +
        ' width="900" height="1200" loading="lazy" decoding="async"' + (i === 0 ? '' : ' data-lazy="1"') + '>';
    }).join('');
    var dots = n > 1 ? '<span class="hm-dots" aria-hidden="true">' + p.photos.map(function (_, i) {
      return '<i' + (i === 0 ? ' class="on"' : '') + '></i>';
    }).join('') + '</span>' : '';
    var nav = n > 1 ? (
      '<button type="button" class="hm-nav prev" data-slide="-1" aria-label="이전 사진">‹</button>' +
      '<button type="button" class="hm-nav next" data-slide="1" aria-label="다음 사진">›</button>'
    ) : '';
    var cap = '<span class="hm-cap"><b>1/' + n + '</b>' + esc(p.photos[0].caption || '') + '</span>';
    return '<div class="hm-media" data-idx="0" data-n="' + n + '">' +
      '<div class="hm-slides">' + imgs + '</div>' + dots + nav + cap +
      '</div>';
  }

  function priceText(p) {
    if (p.price_range) return p.price_range;
    if (p.category === '환전') return '환전소 — 당일 고시 환율 적용';
    return 'Google Maps 가격대 미등록';
  }

  function priceHTML(p) {
    if (p.price_range) {
      return '<b>' + esc(p.price_range) + '</b>' +
        (p.price_bounds ? ' <span class="hm-price-krw" data-price="' + esc(p.id) + '">원화 환산 중…</span>' : '');
    }
    return '<span>' + esc(priceText(p)) + '</span>';
  }

  function contactHTML(p) {
    var bits = [];
    if (p.phone) {
      bits.push('<a href="tel:' + esc(String(p.phone).replace(/\s+/g, '')) + '">' + esc(p.phone) + '</a>');
    }
    if (p.website) {
      bits.push('<a href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer">웹사이트 <span aria-hidden="true">↗</span></a>');
    }
    return bits.join(' · ');
  }

  function cardHTML(p) {
    var c = colorOf(p.category);
    var title = p.short_name || p.name;
    var sub = p.subname || '';
    var rating = (p.rating != null) ? (
      '<span class="hm-rating" title="Google Maps 평점">' +
      '<span class="star" aria-hidden="true">★</span> ' + Number(p.rating).toFixed(1) +
      (p.reviews != null ? ' <span>(' + fmtNum(p.reviews) + ')</span>' : '') + '</span>'
    ) : '';
    var gcat = [p.google_category, p.district].filter(Boolean).join(' · ');
    var tip = p.tip ? '<p class="hm-tip is-tip"><b>꿀팁</b>' + esc(p.tip) + '</p>' : '';
    var contact = contactHTML(p);
    var meta = [];
    if (p.hours) meta.push('<div><dt>영업시간</dt><dd>' + esc(p.hours) + '</dd></div>');
    meta.push('<div><dt>가격대</dt><dd>' + priceHTML(p) + '</dd></div>');
    if (p.address) meta.push('<div><dt>주소</dt><dd>' + esc(p.address) + '</dd></div>');
    if (contact) meta.push('<div><dt>' + (p.phone ? '전화' : '웹사이트') + '</dt><dd>' + contact + '</dd></div>');

    return '<article class="hm-card" id="place-' + esc(p.id) + '" data-id="' + esc(p.id) + '" style="--c:' + c.c + ';--c-soft:' + c.soft + '">' +
      mediaHTML(p) +
      '<div class="hm-body">' +
        '<div class="hm-toprow">' +
          '<span class="hm-badge">' + esc(p.category) + '</span>' + rating +
          (gcat ? '<span class="hm-gcat">' + esc(gcat) + '</span>' : '') +
        '</div>' +
        '<h3 class="hm-name">' + esc(title) + (sub ? ' <small>' + esc(sub) + '</small>' : '') + '</h3>' +
        (p.line ? '<p class="hm-line">' + esc(p.line) + '</p>' : '') +
        tip +
        '<dl class="hm-meta">' + meta.join('') + '</dl>' +
        '<div class="hm-actions">' +
          '<button type="button" class="hm-btn hm-focus" data-id="' + esc(p.id) + '">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5A7 7 0 1 0 5 9.5C5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.4"/></svg>' +
            '지도에서 보기</button>' +
          '<a class="hm-btn hm-btn-go" href="' + esc(p.maps_url) + '" target="_blank" rel="noopener noreferrer">구글 지도 길찾기 <span aria-hidden="true">↗</span></a>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function popupHTML(p) {
    var c = colorOf(p.category);
    var first = p.photos && p.photos[0];
    var img = first
      ? '<img class="hm-pop-img" src="' + esc(first.src) + '" alt="' + esc(first.alt || p.name) + '" width="232" height="116" loading="lazy">'
      : '<div class="hm-pop-noimg" style="--c:' + c.c + ';--c-soft:' + c.soft + '">' + esc(p.category) + ' · No.' + String(p.no).padStart(2, '0') + '</div>';
    var title = p.short_name || p.name;
    var line = p.line || p.tip || '';
    return '<div class="hm-pop" style="--c:' + c.c + ';--c-soft:' + c.soft + '">' +
      img +
      '<div class="hm-pop-body">' +
        '<span class="hm-pop-cat">' + esc(p.category) + (p.rating != null ? ' · ★ ' + Number(p.rating).toFixed(1) : '') + '</span>' +
        '<b>' + esc(title) + '</b>' +
        '<p class="hm-pop-line">' + esc(line) + '</p>' +
        '<div class="hm-pop-links" style="display:flex;gap:6px;flex-wrap:wrap">' +
          '<a class="hm-pop-btn" href="' + esc(p.maps_url) + '" target="_blank" rel="noopener noreferrer">구글 지도 길찾기 ↗</a>' +
          '<button type="button" class="hm-pop-btn hm-pop-card" data-id="' + esc(p.id) + '" style="border:0;cursor:pointer;font-family:inherit">카드 보기</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function chipHTML(c) {
    var col = c.key !== '전체' ? colorOf(c.key).c : '';
    return '<button type="button" class="hm-chip" role="button" aria-pressed="' + (c.key === state.cat) + '" data-cat="' + esc(c.key) + '"' +
      (col ? ' style="--c:' + col + '"' : '') + '>' +
      (col ? '<span class="dot" aria-hidden="true"></span>' : '') +
      esc(c.label) + ' <span class="n">' + c.count + '</span></button>';
  }

  /* ── 지도 ─────────────────────────────────────────── */
  function initMap() {
    if (typeof L === 'undefined') {
      el.map.innerHTML = '<p style="padding:24px;color:#3D4C43;font-size:14px">지도를 불러오지 못했습니다. 아래 장소 카드의 “구글 지도 길찾기”를 이용해 주세요.</p>';
      return;
    }
    var map = L.map(el.map, {
      center: [10.779, 106.701],
      zoom: 13,
      minZoom: 11,
      maxZoom: 18,
      scrollWheelZoom: false,
      zoomControl: true,
      attributionControl: true
    });
    state.map = map;

    // 무료 타일: OpenStreetMap 표준 타일을 먼저 쓰고, 타일 오류가 잇따르면 Esri World Street Map으로 바꿉니다.
    var osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxNativeZoom: 19,
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
    });
    var esri = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      maxNativeZoom: 19,
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
    });
    var errs = 0, swapped = false;
    osm.on('tileerror', function () {
      errs++;
      if (!swapped && errs >= 6) {
        swapped = true;
        map.removeLayer(osm);
        esri.addTo(map);
      }
    });
    osm.addTo(map);
    state.tiles = osm;

    map.on('click', function () { map.scrollWheelZoom.enable(); });
    map.on('mouseout', function () { map.scrollWheelZoom.disable(); });
    // 모바일: 지도 한 번 탭하면 스크롤 휠 줌 활성, 두 손가락 확대로도 조작 가능
    el.map.addEventListener('touchstart', function () { map.scrollWheelZoom.enable(); }, { passive: true });

    state.places.forEach(function (p) {
      var c = colorOf(p.category);
      var icon = L.divIcon({
        className: 'hm-pin-wrap',
        html: '<span class="hm-pin" style="--c:' + c.c + '">' + p.no + '</span>',
        iconSize: [30, 37],
        iconAnchor: [15, 37],
        popupAnchor: [0, -34]
      });
      var m = L.marker([p.lat, p.lng], {
        icon: icon,
        title: p.short_name || p.name,
        alt: (p.short_name || p.name) + ' — ' + p.category + ' · No.' + p.no,
        keyboard: true,
        riseOnHover: true
      });
      m.bindPopup(popupHTML(p), {
        className: 'hm-popup',
        maxWidth: 250,
        minWidth: 232,
        autoPanPadding: [24, 24],
        closeButton: true
      });
      m.on('click', function () { markActive(p.id, { scrollCard: false, fromMap: true }); });
      m.on('popupopen', function (ev) {
        var node = ev.popup.getElement();
        if (!node) return;
        var btn = node.querySelector('.hm-pop-card');
        if (btn) {
          btn.addEventListener('click', function () {
            state.map.closePopup();
            focusCard(p.id, { scroll: true });
          });
        }
      });
      state.markers[p.id] = m;
    });
  }

  /* ── 카드 ↔ 지도 연동 ─────────────────────────────── */
  function setMarkerActive(id) {
    Object.keys(state.markers).forEach(function (k) {
      var m = state.markers[k];
      if (m._icon) m._icon.classList.toggle('hm-pin-active', k === id);
      m.setZIndexOffset(k === id ? 1000 : 0);
    });
  }
  function setCardActive(id) {
    Object.keys(state.cards).forEach(function (k) {
      state.cards[k].classList.toggle('is-active', k === id);
    });
  }
  function markActive(id, opts) {
    opts = opts || {};
    state.active = id;
    setMarkerActive(id);
    setCardActive(id);
    if (opts.scrollCard) focusCard(id, { scroll: true });
  }

  function focusCard(id, opts) {
    var card = state.cards[id];
    if (!card || card.hidden) return;
    if (opts && opts.scroll) {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // Leaflet 지도(#hmMap)는 overflow:hidden이라 scrollIntoView가 지도 안에서 끝나 버립니다.
  // 그래서 창 자체를 스크롤합니다(고정 헤더+툴바 높이만큼 offset).
  function scrollWindowTo(node) {
    if (!node) return;
    var hdr = document.querySelector('header.site');
    var tb = document.querySelector('.hm-toolbar');
    var off = (hdr ? hdr.offsetHeight : 0) + (tb ? tb.offsetHeight : 0) + 14;
    var y = node.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop) - off;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }

  function focusPlace(id, opts) {
    opts = opts || {};
    var p = state.byId[id];
    if (!p) return;
    state.active = id;
    setMarkerActive(id);
    setCardActive(id);
    if (state.map) {
      var m = state.markers[id];
      if (m && state.map.hasLayer(m)) {
        if (opts.scrollMap) {
          scrollWindowTo(document.querySelector('.hm-map-sec'));
        }
        var target = Math.max(state.map.getZoom(), 15.5);
        state.map.setView([p.lat, p.lng], target, { animate: true });
        setTimeout(function () {
          if (state.markers[id] && state.map.hasLayer(state.markers[id])) state.markers[id].openPopup();
        }, opts.scrollMap ? 420 : 260);
      }
    }
  }

  /* ── 필터 ─────────────────────────────────────────── */
  function visiblePlaces() {
    return state.places.filter(matches);
  }

  function applyFilter(opts) {
    opts = opts || {};
    var vis = visiblePlaces();
    var visIds = {};
    vis.forEach(function (p) { visIds[p.id] = true; });

    state.places.forEach(function (p) {
      var card = state.cards[p.id];
      var on = !!visIds[p.id];
      if (card) card.hidden = !on;
      var m = state.markers[p.id];
      if (m && state.map) {
        if (on && !state.map.hasLayer(m)) m.addTo(state.map);
        if (!on && state.map.hasLayer(m)) state.map.removeLayer(m);
      }
    });

    // 활성 카드가 걸러졌으면 해제
    if (state.active && !visIds[state.active]) {
      var prev = state.active;
      state.active = null;
      setCardActive(null);
      setMarkerActive(null);
      if (state.markers[prev] && state.map && state.map.hasLayer(state.markers[prev])) state.map.closePopup();
    }

    // 칩 상태
    if (el.chips) {
      Array.prototype.forEach.call(el.chips.querySelectorAll('.hm-chip'), function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-cat') === state.cat));
      });
    }

    // 개수 문구
    var total = state.places.length;
    if (!vis.length) {
      el.count.textContent = '조건에 맞는 장소가 없습니다 (전체 ' + total + '곳)';
    } else if (vis.length === total) {
      el.count.textContent = '지도에 ' + total + '곳 표시 중 · 맛집 ' + countCat('맛집') + ' · 카페 ' + countCat('카페') + ' · 환전 ' + countCat('환전') + ' · 스파 ' + countCat('스파');
    } else {
      el.count.textContent = vis.length + '곳 표시 중 (전체 ' + total + '곳)' + (state.cat !== '전체' ? ' · ' + state.cat : '') + (state.q ? ' · “' + state.q + '”' : '');
    }
    if (el.listCount) {
      el.listCount.textContent = vis.length === total ? total + '곳' : vis.length + '곳 / ' + total + '곳';
    }
    if (el.empty) el.empty.hidden = vis.length > 0;

    // 지도 범위 맞춤
    if (state.map && opts.fit !== false) {
      var pts = vis.map(function (p) { return [p.lat, p.lng]; });
      if (pts.length === 1) {
        state.map.setView(pts[0], 16, { animate: true });
      } else if (pts.length > 1) {
        state.map.fitBounds(L.latLngBounds(pts), { padding: [34, 34], maxZoom: 15, animate: true });
      }
    }
  }

  function countCat(cat) {
    return state.places.filter(function (p) { return p.category === cat; }).length;
  }

  /* ── 사진 슬라이더 ────────────────────────────────── */
  function slideTo(media, idx) {
    var n = Number(media.getAttribute('data-n')) || 1;
    idx = ((idx % n) + n) % n;
    media.setAttribute('data-idx', String(idx));
    var slides = media.querySelector('.hm-slides');
    if (slides) slides.style.transform = 'translateX(' + (-idx * 100) + '%)';
    var dots = media.querySelectorAll('.hm-dots i');
    Array.prototype.forEach.call(dots, function (d, i) { d.classList.toggle('on', i === idx); });
    var card = media.closest('.hm-card');
    var p = card && state.byId[card.getAttribute('data-id')];
    var cap = media.querySelector('.hm-cap');
    if (cap && p && p.photos && p.photos[idx]) {
      cap.innerHTML = '<b>' + (idx + 1) + '/' + n + '</b>' + esc(p.photos[idx].caption || '');
    }
    var prev = media.querySelector('.hm-nav.prev'), next = media.querySelector('.hm-nav.next');
    if (prev) prev.disabled = false;
    if (next) next.disabled = false;
  }

  /* ── 환율(동→원) ──────────────────────────────────── */
  function round100(v) {
    if (v >= 100000) return Math.round(v / 1000) * 1000;
    if (v >= 10000) return Math.round(v / 100) * 100;
    return Math.round(v / 50) * 50;
  }
  function updateRate(r) {
    var rate = r && r.rates && r.rates.VND ? r.rates.VND : null;
    if (!(rate > 0)) return;
    Array.prototype.forEach.call(document.querySelectorAll('.hm-price-krw'), function (node) {
      var p = state.byId[node.getAttribute('data-price')];
      if (!p || !p.price_bounds) return;
      var b = p.price_bounds, txt = '';
      if (b.under != null) {
        txt = '약 ' + fmtNum(round100(b.under * rate)) + '원 이하';
      } else if (b.over != null) {
        txt = '약 ' + fmtNum(round100(b.over * rate)) + '원 이상';
      } else if (b.lo != null && b.hi != null) {
        txt = '약 ' + fmtNum(round100(b.lo * rate)) + '~' + fmtNum(round100(b.hi * rate)) + '원';
      }
      node.textContent = txt;
    });
    if (el.rateNote) {
      var per1000 = rate * 1000;
      var stamp = '';
      try {
        if (window.DCRate && !r.failed) {
          var d = window.DCRate.sourceDate ? window.DCRate.sourceDate(r) : '';
          if (d) stamp = ' · ' + d + ' 환율';
        }
      } catch (e) { /* noop */ }
      el.rateNote.textContent = '가격대 원화 환산: 1,000₫ ≈ ' + fmtNum(Math.round(per1000)) + '원' + stamp +
        (r.failed ? ' (기본값)' : ' · ' + (r.label || '시장 환율'));
    }
  }

  /* ── 렌더 ─────────────────────────────────────────── */
  function render() {
    var d = state.data;
    state.places = d.places;
    state.byId = {};
    state.hay = {};
    d.places.forEach(function (p) {
      state.byId[p.id] = p;
      state.hay[p.id] = haystack(p);
    });

    // 칩
    el.chips.innerHTML = d.categories.map(chipHTML).join('');

    // 카드
    el.list.innerHTML = d.places.map(cardHTML).join('');
    state.cards = {};
    Array.prototype.forEach.call(el.list.querySelectorAll('.hm-card'), function (card) {
      state.cards[card.getAttribute('data-id')] = card;
    });

    initMap();
    applyFilter();
  }

  function bind() {
    el.chips.addEventListener('click', function (e) {
      var b = e.target.closest('.hm-chip');
      if (!b) return;
      var cat = b.getAttribute('data-cat');
      if (cat === state.cat) return;
      state.cat = cat;
      applyFilter();
    });

    var timer = null;
    el.search.addEventListener('input', function () {
      var v = el.search.value || '';
      el.clear.hidden = !v;
      clearTimeout(timer);
      timer = setTimeout(function () {
        state.q = v.trim();
        applyFilter();
      }, 140);
    });
    el.clear.addEventListener('click', function () {
      el.search.value = '';
      el.clear.hidden = true;
      state.q = '';
      applyFilter();
      el.search.focus();
    });

    el.list.addEventListener('click', function (e) {
      var nav = e.target.closest('.hm-nav');
      if (nav) {
        var media = nav.closest('.hm-media');
        var idx = Number(media.getAttribute('data-idx')) || 0;
        slideTo(media, idx + Number(nav.getAttribute('data-slide')));
        return;
      }
      var focusBtn = e.target.closest('.hm-focus');
      if (focusBtn) {
        focusPlace(focusBtn.getAttribute('data-id'), { scrollMap: true });
        return;
      }
      if (e.target.closest('a, button, input')) return;
      // 카드 클릭 → 지도 핀 포커스 + 팝업
      var card = e.target.closest('.hm-card');
      if (card) focusPlace(card.getAttribute('data-id'), {});
    });
  }

  function load() {
    fetch(DATA_URL, { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (d) {
        state.data = d;
        render();
        bind();
        if (window.DCRate && window.DCRate.load) {
          window.DCRate.load(updateRate);
        } else {
          // 환율 스크립트를 못 불러온 경우: 기본 환율로 원화만 병기
          updateRate({ failed: true, label: '기본값', rates: { VND: 0.05088 } });
        }
      })
      .catch(function (err) {
        state.error = err;
        el.list.innerHTML = '';
        el.empty.hidden = false;
        el.empty.textContent = '장소 목록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요. (' + (err && err.message ? err.message : '네트워크 오류') + ')';
        el.count.textContent = '장소 목록을 불러오지 못했습니다.';
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
})();
