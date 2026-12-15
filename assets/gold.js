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
      const res = await fetch(url,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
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
    const g = manual ? amount('quote') / ($('quoteUnit').value === 'don' ? DON : 1) : priceFor(metal);
    const fee = amount('cost');
    const basis = selling ? amount('basis') : 0;
    const total = grams * g + (selling ? -fee : fee);
    let error = '';
    if (['quote','cost','basis'].some(id => $(id).value && !/^[\d,]+$/.test($(id).value))) error = '단가와 비용은 13자리 이내의 원 단위 숫자로 입력하세요.';
    else if (!valid(grams)) error = '0보다 큰 중량을 입력하세요.';
    else if (!valid(g)) error = manual ? '0보다 큰 매장 단가를 입력하세요.' :
      pending ? '국제 시세를 확인하고 있습니다.' : '시세 조회가 어렵습니다. 매장 단가를 직접 입력하세요.';
    else if (total < 0) error = '차감 비용이 판매 금액보다 큽니다.';
    else if (!Number.isSafeInteger(Math.round(total))) error = '중량과 단가를 확인하세요.';
    show('totalLabel',manual ? (selling ? '예상 판매 수령액' : '예상 구매 총액') : (fee ? '비용 반영 참고액' : '국제 시세 환산액'));
    show('goldTotal',error ? '—' : won(total));
    $('goldTotal').classList.toggle('long',total >= 1e9);
    show('estimate',error || (manual ? '입력한 매장 '+(selling?'매입':'판매')+' 단가 기준' :
      '국제 환산가 기준입니다. 매장 '+(selling?'매입':'판매')+' 단가를 입력하면 '+(selling?'받을':'낼')+' 금액이 나옵니다.'));
    show('weightSummary',metal.name + (valid(grams) ? ' · ' +format(grams/DON) + '돈 (' + format(grams)+'g)' : ''));
    show('perLabel',manual ? '1돈 매장 단가' : '1돈 국제 환산가');
    show('unitPrice',valid(g) ? won(g*DON) : '—');
    show('perGram',valid(g) ? won(g) : '—');
    $('expenseRow').hidden = !fee;
    show('expenseLabel',selling ? '차감 비용' : '추가 비용');
    show('expense',(selling ? '−' : '+') + won(fee));
    $('profitRow').hidden = !!error || !basis;
    if (!error && basis) {
      const diff = Math.round(total) - basis;
      show('profitLabel',manual ? '예상 손익' : '환산가 기준 손익');
      show('profit',(diff>0?'+':'') + won(diff) + ' ('+(diff/basis*100).toFixed(2)+'%)');
    }
    const ref = market[metal.symbol];
    show('quoteTime',manual ? (ref ? '비교용 국제 환산가 · 1돈 ' + won(priceFor(metal)*DON) + ' · ' + ref.note : '매장 견적 기준 · 시세 조회 없이도 계산됩니다.') : ref ? ref.note : '');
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
    show('quoteLabel',selling ? '매장 매입 단가' : '매장 판매 단가');
    show('quoteHelp',metals.get(selected).name + (selling ? ' · 매장에 팔 때 받을 단가를 입력하세요.' : ' · 매장에서 살 때 낼 단가를 입력하세요.'));
    show('costLabel',selling ? '총 차감 비용' : '공임·세금 등 총 추가 비용');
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
  $('weight').addEventListener('input',e=>setWeight(e.target.valueAsNumber,true));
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
  $('refresh').addEventListener('click',()=>{loadMarket();historySeries();});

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
  loadMarket();
  historySeries();
})();
