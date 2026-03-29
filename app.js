/* NeonX Live Crypto & NFT Dashboard (resilient version)
   - Live price updates, OHLC charts, market dominance, NFT data
   - SPA navigation for Dashboard, Markets, Portfolio, NFTs, Settings
   - CoinGecko public API with optional demo API key
   - Added:
       * Chart.js load guard (skip chart init if not loaded)
       * cgFetch retry wrapper (attempts multiple API_BASES)
       * Non-blocking errors with network banner
       * Ripple, tilt, and SPA nav retained
*/
console.log("Loaded JS from:", window.location.href);
// ---------------- Config ----------------
const API_BASES = ['https://api.coingecko.com/api/v3'];
const USD = 'usd';
const REFRESH_MS = 60000;
const CACHE_TTL_MS = 60000;

// Preferred dashboard coins
const DASH_COINS = [
  { id: 'bitcoin', symbol: 'BTC', icon: 'fa-brands fa-bitcoin' },
  { id: 'ethereum', symbol: 'ETH', icon: 'fa-brands fa-ethereum' },
  { id: 'solana', symbol: 'SOL', icon: 'fa-solid fa-sun' },
  { id: 'cardano', symbol: 'ADA', icon: 'fa-solid fa-water' },
];

// Cache
const cache = new Map();
function cacheKey(url, params) { return url + '::' + JSON.stringify(params||{}); }
function setCache(url, params, data) { cache.set(cacheKey(url, params), { t: Date.now(), data }); }
function getCache(url, params) {
  const k = cacheKey(url, params);
  const hit = cache.get(k);
  if (!hit) return null;
  if (Date.now() - hit.t > CACHE_TTL_MS) { cache.delete(k); return null; }
  return hit.data;
}

// API key storage
function getCgKey(){ return localStorage.getItem('cg_demo_key') || ''; }
function setCgKey(v){ localStorage.setItem('cg_demo_key', v||''); }

// API fetch with retry
async function cgFetch(path, params={}) {
  const query = new URLSearchParams(params).toString();
  const headers = {};
  const key = getCgKey();
  if (key) headers['x-cg-demo-api-key'] = key;

  let lastErr;
  for (const base of API_BASES) {
    try {
      const url = `${base}${path}?${query}`;
      const cached = getCache(url, params);
      if (cached) return cached;
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(`API ${path} ${res.status}`);
      const data = await res.json();
      setCache(url, params, data);
      return data;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Network error');
}

// Show network banner
function showNetBanner() {
  if (document.getElementById('netBanner')) return;
  const b = document.createElement('div');
  b.id='netBanner';
  b.style.cssText='position:fixed;bottom:12px;left:12px;right:12px;padding:10px 14px;border-radius:10px;background:#331; color:#ffd; border:1px solid rgba(255,255,255,0.15); z-index:9999;';
  b.textContent='Network/DNS issue detected. Some content may be unavailable. Try reloading or switching network.';
  document.body.appendChild(b);
}
function safe(fn) { return fn().catch(e=>{ console.warn(e); showNetBanner(); }); }

// ---------------- Routing ----------------
const views = [...document.querySelectorAll('.view')];
const navItems = [...document.querySelectorAll('.nav-item')];

function showView(route){
  views.forEach(v => v.classList.toggle('hidden', v.dataset.route !== route));
  navItems.forEach(a => a.classList.toggle('active', a.dataset.go === route));
  if(route === 'markets') loadMarkets();
  if(route === 'nfts') loadNFTsLarge();
  if(route === 'portfolio') renderWatchlist();
}
navItems.forEach(a=>{
  a.addEventListener('click', e=>{
    e.preventDefault();
    showView(a.dataset.go);
  });
});

// ---------------- Sidebar toggle ----------------
const sidebar = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebarToggle');
const isDesktop = () => window.matchMedia('(min-width: 1025px)').matches;
function applySidebarInitial() { if (isDesktop()) sidebar.classList.remove('open'); else sidebar.classList.remove('collapsed'); }
applySidebarInitial();
sidebarToggle.addEventListener('click', () => {
  if (isDesktop()) {
    sidebar.classList.toggle('collapsed');
    document.querySelector('.main').style.marginLeft = sidebar.classList.contains('collapsed') ? '0' : '280px';
  } else {
    sidebar.classList.toggle('open');
  }
});
window.addEventListener('resize', applySidebarInitial);
window.addEventListener('keydown', e=>{
  if(e.key === 'Escape' && sidebar.classList.contains('open')) sidebar.classList.remove('open');
});

// ---------------- UI effects ----------------
function addRipple(e){
  const btn = e.currentTarget;
  const rect = btn.getBoundingClientRect();
  const x = ((e.clientX || (e.touches?.[0]?.clientX ?? 0)) - rect.left) / rect.width * 100;
  const y = ((e.clientY || (e.touches?.[0]?.clientY ?? 0)) - rect.top) / rect.height * 100;
  btn.style.setProperty('--ripple-x', x + '%');
  btn.style.setProperty('--ripple-y', y + '%');
  btn.classList.add('is-rippling');
  setTimeout(()=>btn.classList.remove('is-rippling'), 300);
}
function bindRipples(scope=document){ scope.querySelectorAll('.ripple').forEach(el=>{
  el.addEventListener('click', addRipple);
  el.addEventListener('touchstart', addRipple, {passive:true});
});}
bindRipples();

function enableTilt(node, intensity=8){
  let hover=false;
  const onMove = e => {
    if(!hover) return;
    const rect=node.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    node.style.transform = `rotateX(${py*intensity}deg) rotateY(${-px*intensity}deg)`;
  };
  const onEnter=()=>{ hover=true; node.style.transition='transform .08s ease'; };
  const onLeave=()=>{ hover=false; node.style.transition='transform .25s ease'; node.style.transform='rotateX(0) rotateY(0)'; };
  node.addEventListener('mousemove', onMove); node.addEventListener('mouseenter', onEnter); node.addEventListener('mouseleave', onLeave);
}
document.querySelectorAll('.tilt').forEach(el=>enableTilt(el,8));

// ---------------- Dashboard cards ----------------
const cardsSection = document.getElementById('cardsSection');
function renderCards(coins){
  cardsSection.innerHTML = coins.map(c => `
    <div class="card tilt">
      <div class="card-header">
        <div class="coin">
          <i class="${DASH_COINS.find(d=>d.id===c.id)?.icon || 'fa-solid fa-coins'} glow-icon"></i>
          <h3>${c.name} (${c.symbol.toUpperCase()})</h3>
        </div>
        <span class="chip ${c.price_change_percentage_24h>=0?'up':'down'}">${c.price_change_percentage_24h>=0?'+':''}${(c.price_change_percentage_24h||0).toFixed(2)}%</span>
      </div>
      <div class="card-body">
        <div class="price">$${(c.current_price||0).toLocaleString()}</div>
        <div class="sub">24h Volume: $${(c.total_volume||0).toLocaleString()}</div>
      </div>
    </div>`).join('');
  bindRipples(cardsSection);
  cardsSection.querySelectorAll('.tilt').forEach(el=>enableTilt(el,8));
}
async function loadDashboardCoins(){
  const ids = DASH_COINS.map(d=>d.id).join(',');
  const data = await cgFetch('/coins/markets', {vs_currency:USD, ids, order:'market_cap_desc', price_change_percentage:'24h'});
  renderCards(data);
}
async function refreshCardPrices(){
  const ids = DASH_COINS.map(d=>d.id).join(',');
  const data = await cgFetch('/simple/price', {ids, vs_currencies:USD, include_24hr_change:'true', include_24hr_vol:'true'});
  const arr = DASH_COINS.map(d=>{
    const p = data[d.id]||{};
    return { id:d.id, name:d.symbol, symbol:d.symbol, current_price:p[USD], price_change_percentage_24h:p[`${USD}_24h_change`], total_volume:p[`${USD}_24h_vol`] };
  });
  renderCards(arr);
}

// ---------------- Charts ----------------
function hasChart(){ return typeof window.Chart !== 'undefined'; }
let priceChart;
async function loadOHLC(coinId='bitcoin', days=1){
  if (!hasChart()) return;
  const raw = await cgFetch(`/coins/${coinId}/ohlc`, { vs_currency:USD, days });
  const labels = raw.map(r=>new Date(r[0]).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}));
  const closeSeries = raw.map(r=>r[4]);
  const ctx = document.getElementById('priceChart');
  if(!priceChart){
    const grad = ctx.getContext('2d').createLinearGradient(0,0,0,200);
    grad.addColorStop(0,'rgba(110,124,255,0.35)'); grad.addColorStop(1,'rgba(110,124,255,0.02)');
    priceChart = new Chart(ctx,{type:'line',{labels,datasets:[{label:'BTC Close',closeSeries,borderColor:'#6e7cff',backgroundColor:grad,fill:true,tension:0.35,pointRadius:0,borderWidth:2}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:getComputedStyle(document.documentElement).getPropertyValue('--text')}}}}});
  } else {
    priceChart.data.labels = labels; priceChart.data.datasets[0].data = closeSeries; priceChart.update();
  }
}
document.querySelectorAll('[data-range]').forEach(btn=>{
  btn.addEventListener('click', ()=>loadOHLC('bitcoin', parseInt(btn.dataset.range,10)));
});

let dominanceChart;
async function loadDominance(){
  if (!hasChart()) return;
  const global = await cgFetch('/global', {});
  const d = global.data.market_cap_percentage || {};
  const btc=d.btc||0, eth=d.eth||0, stable=(d.usdt||0)+(d.usdc||0)+(d.dai||0), alts=Math.max(0,100-(btc+eth+stable));
  const domCtx = document.getElementById('dominanceChart');
  if(!dominanceChart){
    dominanceChart = new Chart(domCtx,{type:'doughnut',{labels:['BTC','ETH','Stablecoins','ALTs'],datasets:[{[btc,eth,stable,alts],backgroundColor:['#6e7cff','#b056ff','#27e3ff','#23d1a3']}]},options:{responsive:true,maintainAspectRatio:false}});
  } else {
    dominanceChart.data.datasets[0].data = [btc,eth,stable,alts]; dominanceChart.update();
  }
}

// ---------------- Top Movers ----------------
const moversBody = document.getElementById('moversBody');
async function loadTopMovers(){
  const m = await cgFetch('/coins/markets', {vs_currency:USD, order:'market_cap_desc', per_page:50, price_change_percentage:'24h'});
  const sorted = m.sort((a,b)=>Math.abs(b.price_change_percentage_24h)-Math.abs(a.price_change_percentage_24h)).slice(0,10);
  moversBody.innerHTML = sorted.map(r=>`
    <tr><td><strong>${r.symbol.toUpperCase()}</strong> <span class="sub">${r.name}</span></td>
    <td>$${(r.current_price||0).toLocaleString()}</td>
    <td style="color:${r.price_change_percentage_24h>=0?'var(--up)':'var(--down)'}">${r.price_change_percentage_24h>=0?'+':''}${(r.price_change_percentage_24h||0).toFixed(2)}%</td>
    <td>$${(r.market_cap||0).toLocaleString()}</td>
    <td><button class="btn xs ghost ripple" data-watch="${r.id}">Watch</button></td></tr>`).join('');
  bindRipples(moversBody);
}

// ---------------- Search ----------------
document.getElementById('searchInput').addEventListener('input', e=>{
  const q = e.target.value.trim().toLowerCase();
  if (!q) return loadDashboardCoins();
  cgFetch('/search', {query:q}).then(s=>{
    const ids = (s.coins||[]).slice(0,4).map(c=>c.id).join(',');
    if (!ids) return;
    return cgFetch('/coins/markets',{vs_currency:USD, ids});
  }).then(data=>{ if (data) renderCards(data); }).catch(showNetBanner);
});

// ---------------- Markets view ----------------
let marketsPage=1;
const marketsBody=document.getElementById('marketsBody');
async function loadMarkets(page=marketsPage){
  const data = await cgFetch('/coins/markets',{vs_currency:USD, order:'market_cap_desc', per_page:25, page, price_change_percentage:'24h,7d'});
  marketsPage=page;
  marketsBody.innerHTML=data.map((r,idx)=>`
    <tr><td>${(page-1)*25+idx+1}</td><td><strong>${r.name}</strong> (${r.symbol.toUpperCase()})</td>
    <td>$${(r.current_price||0).toLocaleString()}</td>
    <td>${(r.price_change_percentage_24h||0).toFixed(2)}%</td>
    <td>${(r.price_change_percentage_7d_in_currency||0).toFixed(2)}%</td>
    <td>$${(r.market_cap||0).toLocaleString()}</td>
    <td>$${(r.total_volume||0).toLocaleString()}</td>
    <td><button class="btn xs ghost ripple" data-watch="${r.id}">Watch</button></td></tr>`).join('');
}
document.getElementById('marketsPrev').addEventListener('click', ()=>{ if(marketsPage>1) loadMarkets(marketsPage-1); });
document.getElementById('marketsNext').addEventListener('click', ()=> loadMarkets(marketsPage+1));

// ---------------- Portfolio view ----------------
const watchKey='neonx_watchlist';
function getWatch(){ return JSON.parse(localStorage.getItem(watchKey)||'[]'); }
function setWatch(list){ localStorage.setItem(watchKey,JSON.stringify(list)); }
function addToWatchlist(id){ const list=getWatch(); if(!list.includes(id)){ list.push(id); setWatch(list); renderWatchlist(); } }
function renderWatchlist(){
  const list=getWatch();
  const watchBody=document.getElementById('watchBody');
  if(!list.length){ watchBody.innerHTML='<tr><td colspan="5" class="sub">No items yet.</td></tr>'; return; }
  cgFetch('/coins/markets',{vs_currency:USD, ids:list.join(','), price_change_percentage:'24h'}).then(data=>{
    watchBody.innerHTML=data.map(r=>`
      <tr><td><strong>${r.name}</strong></td>
      <td>$${(r.current_price||0).toLocaleString()}</td>
      <td>${(r.price_change_percentage_24h||0).toFixed(2)}%</td>
      <td class="sub">Demo: 0.00</td>
      <td><button class="btn xs ghost ripple" data-remove="${r.id}">Remove</button></td></tr>`).join('');
  });
}
document.getElementById('watchAddBtn').addEventListener('click', ()=>{
  const q=document.getElementById('watchInput').value.trim();
  if(!q) return;
  cgFetch('/search',{query:q}).then(s=>{
    const id=s.coins?.[0]?.id; if(id) addToWatchlist(id);
    document.getElementById('watchInput').value='';
  });
});

// ---------------- NFTs ----------------
const nftGrid=document.getElementById('nftGrid');
async function loadNFTs(){
  const list = await cgFetch('/nfts/list',{per_page:10, page:1});
  const items = [];
  for(const c of list){
    try {
      const det = await cgFetch(`/nfts/${c.id}`,{});
      items.push({name:det.name||c.name, price:det.floor_price?.usd?`$${det.floor_price.usd}`:'N/A', img:det.image?.small||'https://picsum.photos/300'});
    } catch { items.push({name:c.name, price:'N/A', img:'https://picsum.photos/300'}); }
  }
  renderNFTGrid(nftGrid, items);
}
function renderNFTGrid(container, data){
  container.innerHTML=data.map(item=>`
    <div class="nft-card">
      <img alt="${item.name}" src="${item.img}" />
      <div class="tooltip">${item.name} • ${item.price}</div>
      <div class="nft-meta"><div class="name">${item.name}</div><div class="price">${item.price}</div></div>
    </div>`).join('');
}
document.getElementById('nftSearchBtn').addEventListener('click', ()=>{
  const q=document.getElementById('nftSearchInput').value.trim().toLowerCase();
  loadNFTsLarge(q);
});
async function loadNFTsLarge(query=''){
  let list = await cgFetch('/nfts/list',{per_page:20, page:1});
  if(query) list=list.filter(x=>(x.name||x.id).toLowerCase().includes(query));
  const items=[];
  for(const c of list){
    try {
      const det=await cgFetch(`/nfts/${c.id}`,{});
      items.push({name:det.name||c.name, price:det.floor_price?.usd?`$${det.floor_price.usd}`:'N/A', img:det.image?.small||'https://picsum.photos/300'});
    } catch { items.push({name:c.name, price:'N/A', img:'https://picsum.photos/300'}); }
  }
  renderNFTGrid(document.getElementById('nftGridLarge'), items);
}

// ---------------- Settings ----------------
document.getElementById('saveKeyBtn').addEventListener('click', ()=>{
  setCgKey(document.getElementById('cgKeyInput').value.trim());
  document.getElementById('keyStatus').textContent='Saved.';
  setTimeout(()=>document.getElementById('keyStatus').textContent='',2000);
});

// ---------------- Init ----------------
async function init(){
  await safe(loadDashboardCoins);
  await safe(loadTopMovers);
  if (hasChart()) {
    await safe(()=>loadOHLC('bitcoin',1));
    await safe(loadDominance);
  }
  await safe(loadNFTs);
}
init();
setInterval(()=>{ refreshCardPrices().catch(showNetBanner); loadTopMovers().catch(showNetBanner); loadDominance().catch(showNetBanner); }, REFRESH_MS);
