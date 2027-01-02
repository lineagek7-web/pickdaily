(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const show = (id, value) => { $(id).textContent = value; };
  const DON = 3.75;
  const OUNCE = 31.1034768;
  const DAY = 86400000;
  const metals = new Map([
    ['24', {name:'순금 24K', symbol:'XAU', ratio:1}],
    ['18', {name:'18K', symbol:'XAU', ratio:0.75}],
    ['14', {name:'14K', symbol:'XAU', ratio:0.585}],
    ['pt', {name:'백금', symbol:'XPT', ratio:1}],
    ['ag', {name:'은', symbol:'XAG', ratio:1}]
  ]);
  const valid = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
  const format = n => n.toLocaleString('ko-KR', {maximumFractionDigits:5});
  const won = n => Math.round(n).toLocaleString('ko-KR') + '원';
  const stamp = t => new Date(t + 9*3600000).toISOString().slice(0,16).replace('T',' ');
  const asDay = t => new Date(t).toISOString().slice(0,10);
  const age = date => (Date.parse(DCRate.today()) - Date.parse(date)) / DAY;
  let selected = '24', mode = 'sell', unit = 'don', grams = 5 * DON;
  let days = 7, pending = true, samples = [], plotRun = 0;
  const market = {};
  const prices = new Map();
  const cache = new Map();

  function updateChoice(id,key,current) {
    $(id).querySelectorAll('button').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset[key] === current));
    });
  }
  function onChoice(id,key,action) {
    $(id).addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button) action(button.dataset[key]);
    });
  }

  // Reuse public prices only. User-entered values live in the tab, never in storage.
  async function request(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5500);
    try {
      const res = await fetch(url,{cache:url.startsWith('https://kcgold.co.kr/')?'no-store':'default',signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if (res.ok) return await res.json();
    } catch (_) { /* allow the next source or manual entry */ }
    finally { clearTimeout(timer); }
    return null;
  }
  function cached(key, ttl, get) {
    const id = 'dc_metal_v1_' + key;
    if (cache.has(key)) return cache.get(key);
    try {
      const pair = JSON.parse(localStorage.getItem(id));
      if (pair && Date.now() >= pair.time && Date.now() - pair.time < ttl) return Promise.resolve(pair.data);
    } catch (_) {}
    const task = get().then(data => {
      if (data) {
        try { localStorage.setItem(id,JSON.stringify({time:Date.now(), data})); } catch (_) {}
      }
      return data;
    }).finally(() => cache.delete(key));
    cache.set(key,task);
    return task;
  }
  function spot(symbol) {
    return cached(symbol,60000,async () => {
      const data = await request('https://api.gold-api.com/price/' + symbol);
      if (!data || data.symbol !== symbol || !valid(data.price)) return null;
      const time = Date.parse(data.updatedAt);
      if (!Number.isFinite(time) || time > Date.now()+300000) return null;
      return {price:data.price,time};
    });
  }
  function daily(day) {
    // A single historical USD snapshot provides both FX and metal prices.
    return cached(day,day === 'latest' ? 3600000 : 7*DAY,async () => {
      const urls = ['https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@'+day+'/v1/currencies/usd.min.json',
                    'https://'+day+'.currency-api.pages.dev/v1/currencies/usd.json'];
      for (const url of urls) {
        const data = await request(url);
        if (!data || !data.usd || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) continue;
        if (day !== 'latest' && data.date !== day) continue;
        const r = data.usd;
        if (!valid(r.krw) || !valid(r.xau)) continue;
        const result = {date:data.date};
        for (const symbol of ['XAU','XAG','XPT']) {
          const units = r[symbol.toLowerCase()];
          if (valid(units)) result[symbol] = r.krw / units / OUNCE;
        }
        return result;
      }
      return null;
    });
  }
  function priceFor(m) {
    const value = market[m.symbol];
    return value && valid(value.perG) ? value.perG * m.ratio : null;
  }
  function table() {
    const rows = $('quotesTable');
    rows.replaceChildren();
    for (const [id,m] of metals) {
      const tr = rows.insertRow();
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = m.name;
      tr.appendChild(th);
      tr.classList.toggle('active', id === selected);
      const rate = priceFor(m);
      for (const weight of [DON,1]) tr.insertCell().textContent = rate ? won(rate * weight) : pending ? '…' : '—';
    }
    const dates = [...new Set(Object.values(market).map(p=>p.label))];
    show('marketTime', pending ? '국제 시세를 확인 중입니다.' :
      (dates.length ? dates.join(' / ') + ' · 시세별 기준 시각은 위 결과에서 확인하세요.' : '시세를 불러오지 못했습니다. 매장 단가를 입력해 계산할 수 있습니다.'));
  }
  async function loadMarket() {
    pending = true;
    $('refresh').disabled = true;
    show('refresh','조회 중…');
    table();
    const fx = new Promise(resolve => DCRate.load(resolve));
    const last = daily('latest');
    await Promise.all(['XAU','XAG','XPT'].map(async symbol => {
      const [value,r] = await Promise.all([spot(symbol),fx]);
      const day = DCRate.sourceDate(r);
      const ageSpot = value && age(stamp(value.time).slice(0,10));
      if (r.live && valid(r.rates.USD) && age(day) >= 0 && age(day) <= 4 && value && ageSpot >= 0 && ageSpot <= 4) {
        const perG = value.price * r.rates.USD / OUNCE;
        market[symbol] = {
          perG, label:'Gold API · 환율 ' + day + ' 기준',
          note:'Gold API · ' + stamp(value.time) + ' KST · $' + format(+value.price.toFixed(2)) + '/oz' +
            ' · 환율 ' + day + ' 기준 ' + format(+r.rates.USD.toFixed(2)) + '원/$'
        };
      } else {
        const d = await last;
        if (d && valid(d[symbol]) && age(d.date)>=0 && age(d.date)<=4) {
          market[symbol] = {perG:d[symbol],label:'Currency API · ' + d.date, note:'Currency API · ' + d.date + ' 일별 기준'};
        } else delete market[symbol];
      }
      table();
      render();
    }));
    pending = false;
    table();
    render();
    show('refresh','새로고침');
    $('refresh').disabled = false;
  }

  // KCG labels trades from the dealer's side. The UI always uses the customer's side.
  const categories = {
    '24': {buy:'gold_24k_sell', sell:'gold_24k_buy'},
    '18': {sell:'gold_18k_buy'},
    '14': {sell:'gold_14k_buy'}
  };
  const localURLs = ['https://kcgold.co.kr/api/v1/prices','https://kcgold.co.kr/feeds/prices-current.json'];
  const refreshInterval = 5*60000;
  let local = null, localBusy = false, localFailed = false, lastCheck = 0;
  function parseLocal(feed) {
    if (!feed || !Array.isArray(feed.prices) || !feed.announcement) return null;
    const source = feed.announcement, time = Date.parse(source.announcedAt);
    if (!Number.isFinite(time) || time > Date.now()+300000 || time < Date.now()-4*DAY) return null;
    const rates = {};
    for (const row of feed.prices) {
      if (!row || !valid(row.value) || row.unit !== '3.75g' || !Number.isSafeInteger(row.value)) continue;
      if (Date.parse(row.announcedAt) !== time) continue;
      if (!/^gold_(24k_(buy|sell)|(18|14)k_buy)$/.test(row.category)) continue;
      rates[row.category] = row.value;
    }
    if (!(rates.gold_24k_sell > rates.gold_24k_buy)) return null;
    const closed = source.status === 'outside-hours';
    const caution = closed ? '영업시간 외' : (source.isStale || source.requiresTradeConfirmation) ? '거래 전 확인' : '';
    return {time,rates,caution};
  }
  const domesticRate = (id,side) => local && local.rates[categories[id]?.[side]];
  function localDisplay(id,side) {
    if (!categories[id]?.[side]) return '미고시';
    const rate = domesticRate(id,side);
    return rate ? won(rate) : localBusy ? '조회 중' : '조회 불가';
  }
  function localStamp() {
    if (!local) return localBusy ? '국내 시세 조회 중' : '국내 시세 조회 실패';
    const old = Date.now()-local.time > DAY;
    const note = localFailed ? '갱신 실패 · 직전 고시' :
      old ? '최근 고시 · 거래 전 확인' : local.caution;
    return stamp(local.time)+' 고시'+(note ? ' · '+note : '');
  }
  function renderLocal() {
    const hasListing = !!categories[selected];
    show('localLabel',hasListing ? '국내 고시가 · 1돈 (3.75g)' : '국내 1돈 가격 · 직접 입력');
    show('localBuy',localDisplay(selected,'buy'));
    show('localSell',localDisplay(selected,'sell'));
    show('localTime',hasListing ? localStamp() : '해당 품목의 1돈 고시가 없음');
    const tableBody = $('domesticTable');
    tableBody.replaceChildren();
    for (const id of ['24','18','14']) {
      const tr = tableBody.insertRow();
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = metals.get(id).name;
      tr.appendChild(th);
      tr.classList.toggle('active',id === selected);
      for (const side of ['buy','sell']) tr.insertCell().textContent = localDisplay(id,side);
    }
    show('domesticNote',localStamp() + (local ? ' · 한국 시간' : localBusy ? '' : ' · 다시 조회하거나 매장 단가를 입력하세요.'));
    $('localRefresh').disabled = localBusy;
    show('localRefresh',localBusy ? '조회 중…' : '새로고침');
  }
  async function loadLocal() {
    if (localBusy) return;
    localBusy = true;
    lastCheck = Date.now();
    if (local && Date.now()-local.time > 4*DAY) local = null;
    renderLocal();
    render();
    let next = null;
    for (const url of localURLs) {
      const value = parseLocal(await request(url));
      if (!value || (local && value.time < local.time)) continue;
      if (!next || value.time > next.time) next = value;
      if (next.rates.gold_14k_buy && next.rates.gold_18k_buy && Date.now()-next.time < DAY) break;
    }
    if (next) local = next;
    localFailed = !next;
    localBusy = false;
    renderLocal();
    render();
  }
  function refreshIfDue() {
    if (!document.hidden && Date.now()-lastCheck >= refreshInterval) loadLocal();
  }
  $('localRefresh').addEventListener('click',loadLocal);
  $('autoReturn').addEventListener('click',()=>{
    $('quote').value = '';
    render();
    $('quote').focus();
  });
  document.addEventListener('visibilitychange',refreshIfDue);
  window.addEventListener('pageshow',refreshIfDue);
  setInterval(refreshIfDue,refreshInterval);

  function amount(id) { return Number($(id).value.replace(/,/g,'')); }
  function setWeight(gramsValue, edit = false) {
    grams = gramsValue;
    if (!edit) $('weight').value = valid(grams) ? +(grams / (unit === 'don' ? DON : 1)).toFixed(8) : '';
    const dons = grams / DON;
    const handle = Math.max(1,Math.min(100,Math.round(dons || 1)));
    $('slider').value = handle;
    $('slider').style.setProperty('--fill',(handle-1) / 99 * 100 + '%');
    $('slider').setAttribute('aria-valuetext',handle + '돈');
    show('convertedWeight',!valid(grams) ? '1돈 = 3.75g' : unit === 'don' ? format(grams)+'g' : '약 '+format(dons)+'돈');
    updateChoice('weights','weight',String(dons));
    render();
  }
  function render() {
    const metal = metals.get(selected);
    const selling = mode === 'sell';
    const manual = $('quote').value !== '';
    const rate = domesticRate(selected,mode);
    const listed = !!categories[selected]?.[mode];
    const referenceOnly = !manual && !categories[selected];
    const g = manual ? amount('quote') / ($('quoteUnit').value === 'don' ? DON : 1) :
      rate ? rate / DON : referenceOnly ? priceFor(metal) : null;
    const fee = amount('cost');
    const basis = selling ? amount('basis') : 0;
    const total = grams * g + (selling ? -fee : fee);
    const direction = selling ? '매입' : '판매';
    const pendingRate = listed && !rate && localBusy;
    $('autoReturn').hidden = !manual;
    show('autoReturn',rate ? '고시가로 되돌리기' : '직접 입력 지우기');
    $('quote').placeholder = rate ? format(Math.round(rate/($('quoteUnit').value === 'gram' ? DON : 1))) :
      pendingRate ? '시세 조회 중' : '단가 직접 입력';
    show('quoteLabel','매장 '+direction+' 단가'+(rate || pendingRate || referenceOnly ? ' (선택)' : ''));
    show('quoteHelp',manual ? '입력한 단가가 우선 적용됩니다. 지우면 기본 계산으로 돌아갑니다.' :
      rate ? '고시가 자동 적용 중 · 다른 매장 견적이 있으면 입력하세요.' :
      pendingRate ? '국내 고시가를 확인하고 있습니다.' :
      !listed ? '1돈당 고시가가 없습니다. 매장 견적을 입력하세요.' : '조회에 실패했습니다. 다시 조회하거나 단가를 입력하세요.');
    let error = '';
    if (['quote','cost','basis'].some(id => $(id).value && !/^[\d,]+$/.test($(id).value))) error = '단가와 비용은 13자리 이내의 원 단위 숫자로 입력하세요.';
    else if (!valid(grams)) error = '0보다 큰 중량을 입력하세요.';
    else if (!valid(g)) {
      if (manual) error = '0보다 큰 매장 단가를 입력하세요.';
      else if (pendingRate) error = '국내 고시가를 확인하고 있습니다.';
      else if (referenceOnly) error = pending ? '국제 시세를 확인하고 있습니다.' : '시세 조회가 어렵습니다. 매장 단가를 입력하세요.';
      else if (!listed) error = metal.name+' 제품은 공임과 디자인에 따라 가격이 달라집니다. 매장 판매 단가를 입력하세요.';
      else error = '국내 고시가를 불러오지 못했습니다. 새로고침하거나 매장 단가를 입력하세요.';
    }
    else if (total < 0) error = '차감 비용이 판매 금액보다 큽니다.';
    else if (!Number.isSafeInteger(Math.round(total))) error = '중량과 단가를 확인하세요.';
    show('totalLabel',referenceOnly ? (fee ? '비용 반영 참고액' : '국제 시세 환산액') : (selling ? '예상 판매 수령액' : '예상 구매 총액'));
    show('goldTotal',error ? '—' : won(total));
    $('goldTotal').classList.toggle('long',total >= 1e9);
    const warning = localFailed ? '직전 고시가 · 갱신 실패' : '국내 고시가 자동 적용';
    show('estimate',error || (manual ? '입력한 매장 '+direction+' 단가 기준' :
      referenceOnly ? '국제 시세를 환산한 참고액입니다. 실제 거래 단가는 직접 입력하세요.' :
      warning + (selling ? ' · 감정 후 달라질 수 있습니다.' : ' · 부가세 포함, 공임 별도')));
    show('weightSummary',metal.name + (valid(grams) ? ' · ' +format(grams/DON) + '돈 (' + format(grams)+'g)' : ''));
    show('perLabel',manual ? '1돈 매장 단가' : referenceOnly ? '1돈 국제 환산가' : selling ? '1돈 팔 때' : '1돈 살 때');
    show('unitPrice',valid(g) ? won(g*DON) : '—');
    show('perGram',valid(g) ? won(g) : '—');
    $('expenseRow').hidden = !fee;
    show('expenseLabel',selling ? '차감 비용' : '추가 비용');
    show('expense',(selling ? '−' : '+') + won(fee));
    $('profitRow').hidden = !!error || !basis;
    if (!error && basis) {
      const diff = Math.round(total) - basis;
      show('profitLabel',referenceOnly ? '환산가 기준 손익' : '예상 손익');
      show('profit',(diff>0?'+':'') + won(diff) + ' ('+(diff/basis*100).toFixed(2)+'%)');
    }
    const ref = market[metal.symbol];
    const note = rate ? '한국센터금거래소 · '+localStamp() : '';
    const compare = ref ? '국제 환산가 · 1돈 '+won(priceFor(metal)*DON) : '';
    show('quoteTime',manual ? (rate ? '비교용 국내 고시가 · 1돈 '+won(rate)+' · '+note : compare || '매장 견적 기준') :
      referenceOnly ? ref?.note || '' : rate ? [note,compare].filter(Boolean).join('\n') : '');
  }
  function saveFields() {
    prices.set(mode+selected,['quote','quoteUnit','cost','basis'].map(id => $(id).value));
  }
  function restoreFields() {
    const values = prices.get(mode+selected) || ['', 'don','',''];
    ['quote','quoteUnit','cost','basis'].forEach((id,i)=>$(id).value=values[i]);
    const selling = mode === 'sell';
    updateChoice('trade','mode', mode);
    updateChoice('metals','metal', selected);
    renderLocal();
    show('costLabel',selling ? '총 차감 비용' : '공임 등 총 추가 비용');
    show('costTitle',selling ? '차감 비용과 구입가 입력' : '공임과 추가 비용 입력');
    $('basisField').hidden = !selling;
    table();
    render();
  }
  onChoice('trade','mode',next=>{ saveFields(); mode=next; restoreFields(); });
  onChoice('metals','metal',next=>{ saveFields(); selected=next; restoreFields(); draw(); });
  onChoice('weights','weight',n=>setWeight(Number(n)*DON));
  onChoice('units','unit',next=>{ unit=next; updateChoice('units','unit',unit); setWeight(grams); });
  $('slider').addEventListener('input',e=>setWeight(+e.target.value * DON));
  // Direct typing uses the unit selected beside the field: 돈 is converted to grams (1돈 = 3.75g), g stays as grams.
  $('weight').addEventListener('input',e=>{
    const typed = e.target.valueAsNumber;
    setWeight(unit === 'don' ? typed * DON : typed, true);
  });
  $('quoteUnit').addEventListener('change',render);
  for (const id of ['quote','basis','cost']) {
    $(id).addEventListener('input',e=>{
      const field = e.target;
      const digits = field.value.trim().replace(/[,원\s]/g,'');
      if (!/^\d{0,13}$/.test(digits)) {
        field.value = '입력 오류';
        field.select();
      } else {
        const at = field.value.slice(0,field.selectionStart).replace(/\D/g,'').length;
        field.value = digits ? format(+digits) : '';
        let pos = 0, n = 0;
        while (pos < field.value.length && n < at) if (field.value[pos++] !== ',') n++;
        field.setSelectionRange(pos,pos);
      }
      render();
    });
  }
  $('reset').addEventListener('click',()=>{
    prices.clear();
    mode='sell'; selected='24'; unit='don';
    document.querySelector('.costs').open=false;
    updateChoice('units','unit',unit);
    restoreFields();
    setWeight(5*DON);
    draw();
  });
  $('refresh').addEventListener('click',()=>{loadLocal();loadMarket();historySeries();});

  // Render actual observations only. No interpolation of missing dates.
  let historyPending = true;
  async function historySeries() {
    historyPending = true;
    const seq = ++plotRun;
    const period = days;
    samples = [];
    draw();
    const latest = await daily('latest');
    if (seq !== plotRun) return;
    if (!latest || age(latest.date)<0 || age(latest.date)>4) { historyPending = false; draw(true); return; }
    const end = Date.parse(latest.date);
    const count = period === 7 ? 7 : period === 30 ? 11 : 13;
    const dates = Array.from({length:count-1},(_,i)=>asDay(end - DAY*Math.round((i+1)*(period-1)/(count-1))));
    const results = [latest];
    async function worker() {
      while (dates.length && seq === plotRun) {
        const data = await daily(dates.shift());
        if (data) results.push(data);
      }
    }
    await Promise.all([worker(),worker(),worker()]);
    if (seq !== plotRun) return;
    historyPending = false;
    samples = results.sort((a,b)=>a.date.localeCompare(b.date));
    draw(true);
  }
  function draw(done = samples.length > 0 || !historyPending) {
    const m = metals.get(selected);
    const data = samples.filter(d=>valid(d[m.symbol])).map(d=>({
      date:d.date,value:d[m.symbol] * m.ratio * DON
    }));
    const area = $('chart');
    area.replaceChildren();
    show('chartTitle', m.name + ' 추이');
    show('chartValue','—');
    show('change','');
    if (data.length<2) {
      show('historyNote',done ? '조회 가능한 과거 가격이 부족합니다. 다른 기간을 선택해 보세요.' : '과거 시세를 확인 중입니다.');
      return;
    }
    const values = data.map(d=>d.value);
    const first = data[0], last = data[data.length-1];
    const min = Math.min(...values), max = Math.max(...values);
    const x = d=>8+484*(Date.parse(d.date)-Date.parse(first.date))/(Date.parse(last.date)-Date.parse(first.date));
    const y = d=>max===min ? 77 : 142-130*(d.value-min)/(max-min);
    const ns = 'http://www.w3.org/2000/svg';
    function svg(parent,name,attrs) {
      const el = document.createElementNS(ns,name);
      for(const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
      parent.appendChild(el);
      return el;
    }
    const graph=svg(area,'svg',{viewBox:'0 0 500 160',role:'img','aria-label':m.name+' 1돈 최저 '+won(min)+' 최고 '+won(max)});
    const grad=svg(svg(graph,'defs',{}),'linearGradient',{id:'shade',x1:0,x2:0,y1:0,y2:1});
    svg(grad,'stop',{offset:0,'stop-color':'#e6bb58','stop-opacity':.38});
    svg(grad,'stop',{offset:1,'stop-color':'#e6bb58','stop-opacity':0});
    for(const height of [12,77,142]) svg(graph,'path',{d:'M8 '+height+'h484',stroke:'#e3e7dd','stroke-dasharray':'4 5'});
    const path = data.map((d,i)=>(i ? 'L':'M')+x(d)+' '+y(d)).join('');
    svg(graph,'path',{d:path+'V160H8Z',fill:'url(#shade)'});
    svg(graph,'path',{d:path,stroke:'#ad761d','stroke-width':3.1,fill:'none','stroke-linejoin':'round'});
    const dots=data.map(d=>svg(graph,'circle',{cx:x(d),cy:y(d),r:4,fill:'white',stroke:'#ad761d','stroke-width':2.5}));
    const labels=document.createElement('div');
    labels.className='flex-between caption';
    for(const point of [first,last]) {
      const label = document.createElement('span');
      label.textContent=point.date;
      labels.appendChild(label);
    }
    area.appendChild(labels);
    const range=document.createElement('input');
    range.type='range'; range.min=0; range.max=data.length-1; range.value=range.max;
    range.setAttribute('aria-label','날짜별 환산가');
    area.appendChild(range);
    function focusPoint(index) {
      const d=data[index], prev=data[index-1];
      const gap=prev ? (Date.parse(d.date)-Date.parse(prev.date))/DAY : 0;
      const pct=prev ? (d.value/prev.value-1)*100 : 0;
      show('chartValue',won(d.value));
      show('change',!prev ? '첫 기준일' : (gap===1?'전일 대비 ':gap+'일 전 대비 ')+(pct>0?'+':'')+pct.toFixed(2)+'%');
      show('historyNote', d.date + ' · 조회값 최저 ' +won(min)+' · 최고 '+won(max) + ' · '+data.length+'개 시점');
      dots.forEach((dot,i)=>{
        dot.setAttribute('r',i===index?6.5:4);
        dot.setAttribute('fill',i===index?'#ad761d':'white');
      });
      range.value=index;
      range.setAttribute('aria-valuetext',d.date+' '+won(d.value));
    }
    range.addEventListener('input',()=>focusPoint(+range.value));
    graph.addEventListener('pointermove',move);
    graph.addEventListener('pointerdown',move);
    function move(e) {
      const box=graph.getBoundingClientRect();
      const p=500*(e.clientX-box.left)/box.width;
      const nearest=data.reduce((i,d,j)=> Math.abs(x(d)-p)<Math.abs(x(data[i])-p) ? j : i,0);
      focusPoint(nearest);
    }
    focusPoint(data.length-1);
  }
  onChoice('periods','days',v=>{days=Number(v);updateChoice('periods','days',v);historySeries();});
  restoreFields();
  setWeight(grams);
  loadLocal();
  loadMarket();
  historySeries();
})();
