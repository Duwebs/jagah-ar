const AG = window.AntiGem || (() => {
  // Browser/PWA shim so the same app works outside AntiGem.
  const mem = { pins: null };
  const store = {
    get(k, fb=null){ try{ const v = localStorage.getItem('jagah:'+k); return v?JSON.parse(v):fb; }catch{return fb;} },
    set(k,v){ try{ localStorage.setItem('jagah:'+k, JSON.stringify(v)); }catch(e){ console.warn('store set fail',e);} },
    remove(k){ localStorage.removeItem('jagah:'+k); },
    keys(){ return Object.keys(localStorage).filter(k=>k.startsWith('jagah:')).map(k=>k.slice(6)); },
    clear(){ for(const k of Object.keys(localStorage)){ if(k.startsWith('jagah:')) localStorage.removeItem(k);} }
  };
  // simple file store using IndexedDB for blobs
  const dbp = (() => new Promise((res, rej) => {
    const req = indexedDB.open('jagah-files', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('files'); };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  }))();
  async function idbGet(key){ const db=await dbp; return new Promise((res,rej)=>{ const tx=db.transaction('files','readonly'); const r=tx.objectStore('files').get(key); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); }
  async function idbPut(key,val){ const db=await dbp; return new Promise((res,rej)=>{ const tx=db.transaction('files','readwrite'); tx.objectStore('files').put(val,key); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); }
  async function idbDel(key){ const db=await dbp; return new Promise((res,rej)=>{ const tx=db.transaction('files','readwrite'); tx.objectStore('files').delete(key); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); }
  const urlCache = new Map();
  function toast(msg){ let t=document.getElementById('__toast'); if(!t){t=document.createElement('div'); t.id='__toast'; t.style.cssText='position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#222;color:#fff;padding:10px 14px;border-radius:12px;font:13px sans-serif;z-index:9999;max-width:80vw;text-align:center;opacity:0;transition:opacity .2s'; document.body.appendChild(t);} t.textContent=msg; t.style.opacity='1'; clearTimeout(t._h); t._h=setTimeout(()=>t.style.opacity='0',2200); }
  return {
    storage: store,
    fs: {
      async mkdir(){},
      async write(path, data){
        const blob = (data instanceof Blob) ? data : new Blob([data], {type:'application/octet-stream'});
        await idbPut(path, blob);
        if(urlCache.has(path)){ URL.revokeObjectURL(urlCache.get(path)); urlCache.delete(path); }
      },
      async read(path, opts={}){
        const blob = await idbGet(path);
        if(!blob) throw new Error('Not found: '+path);
        if(opts.encoding === 'base64'){
          const buf = await blob.arrayBuffer();
          let bin=''; const bytes=new Uint8Array(buf); for(let i=0;i<bytes.length;i++) bin+=String.fromCharCode(bytes[i]); return btoa(bin);
        }
        return await blob.text();
      },
      async delete(path){ await idbDel(path); if(urlCache.has(path)){ URL.revokeObjectURL(urlCache.get(path)); urlCache.delete(path);} },
      url(path){
        // async in reality but our code calls it sync; return cached blob url if any, else placeholder and resolve async
        if(urlCache.has(path)) return urlCache.get(path);
        const placeholder = '';
        // kick off async load
        idbGet(path).then(blob=>{ if(blob){ const u=URL.createObjectURL(blob); urlCache.set(path,u); // update imgs
          document.querySelectorAll('img').forEach(img=>{ if(img.dataset.path===path) img.src=u; });
        }}).catch(()=>{});
        return placeholder;
      },
      async pick({accept,multiple}={}){ return new Promise((resolve)=>{ const inp=document.createElement('input'); inp.type='file'; if(accept) inp.accept = (Array.isArray(accept)?accept.join(','):accept); inp.multiple=!!multiple; inp.onchange=async()=>{ const files=[]; for(const f of (inp.files||[])){ const path='data/imports/'+f.name; await idbPut(path,f); files.push({name:f.name,path,size:f.size,type:f.type}); } resolve(files); }; inp.click(); }); },
      _idbGet: idbGet, _urlCache: urlCache
    },
    ui: {
      toast,
      async confirm({title,message,ok,cancel}){ return window.confirm((title?title+'\n\n':'')+(message||'')); },
      async alert({title,message}){ window.alert((title?title+'\n\n':'')+(message||'')); }
    },
    device: {
      async haptic(kind){ if(navigator.vibrate){ const ms = kind==='heavy'?30: kind==='success'?20:10; navigator.vibrate(ms); } },
      async share(data){ if(navigator.share){ try{ await navigator.share(data); }catch{} } else { await this.copy(data.url||data.text||''); toast('Link copied'); } },
      async copy(text){ try{ await navigator.clipboard.writeText(text); toast('Copied'); }catch{ } },
      async openUrl(url){ window.open(url, '_blank'); }
    },
    permissions: { async request(){ return 'granted'; }, query(){ return 'granted'; }, all(){ return {}; } },
    intent: { async send({path, title, text, type}={}) {
      // try web share with file
      try {
        const blob = await idbGet(path);
        if(blob && navigator.canShare){
          const file = new File([blob], (path||'pin.json').split('/').pop(), {type: type||'application/json'});
          if(navigator.canShare({files:[file]})) { await navigator.share({files:[file], title, text}); return; }
        }
      } catch(e) { console.warn('share failed', e); }
      // fallback download
      try {
        const blob = await idbGet(path);
        if(blob){ const u=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=u; a.download=(path||'pin.json').split('/').pop(); a.click(); setTimeout(()=>URL.revokeObjectURL(u),1000); return; }
      } catch(e){}
      toast('Share not supported');
    }},
    on(){},
    off(){},
    onBack(fn){ window.addEventListener('popstate', ()=>{ try{ fn(); }catch{} }); return ()=>{}; },
    reload(){ location.reload(); }
  };
})();
const APP_VERSION = '1.0.3';
const APP_VERSION_CODE = 1000003;
const RELEASES_URL = 'https://github.com/Duwebs/jagah-ar/releases';
const UPDATE_MANIFEST_URL = 'https://gist.githubusercontent.com/Duwebs/b9f8a40fb364a3d98a509ea89f1bee46/raw/jagah-version.json';

// ---------- state ----------
let pins = loadPins(); // [{id, lat, lng, note, photoPath, photoUrl, createdAt}]
let myLat = null;
let myLng = null;
let myLocSource = '';
let heading = null; // degrees 0-360, 0 = north
let arStream = null;
let dropStream = null;
let capturedPhotoData = null; // dataURL
let mapZoom = 17;
let mapLat = 20.5937;  // India center fallback
let mapLng = 78.9629;
try {
  const last = AG.storage.get('lastLoc', null);
  if (last && typeof last.lat === 'number' && typeof last.lng === 'number') {
    mapLat = last.lat; mapLng = last.lng; mapZoom = last.zoom || 17;
  }
} catch {}
let mapDragging = false;
let mapDragStart = null;
let activePinId = null;
let orientationHandlerAttached = false;

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const cam = $('cam');
const dropCam = $('drop-cam');
const overlay = $('ar-overlay');
const ctx = overlay.getContext('2d');
const locStatus = $('loc-status');
const hudHeading = $('hud-heading');
const hudCount = $('hud-count');
const arEmpty = $('ar-empty');
const arEmptyText = $('ar-empty-text');
const radarPins = $('radar-pins');
const radarSweep = $('radar-sweep');

function showPage(name) {
  ['ar', 'drop', 'pins'].forEach(p => {
    $('page-' + p).classList.toggle('screen-hidden', p !== name);
  });
  document.querySelectorAll('.bnav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.page === name));
  if (name === 'ar') { startArCamera(); renderAr(); }
  else { stopArCamera(); }
  if (name === 'drop') { startDropCamera(); syncMap(); }
  else { stopDropCamera(); }
  if (name === 'pins') { renderPinsList(); }
}

// ---------- storage ----------
function loadPins() {
  try { return AG.storage.get('pins', []) || []; } catch { return []; }
}
function savePins() {
  AG.storage.set('pins', pins.map(p => ({
    id: p.id, lat: p.lat, lng: p.lng, note: p.note || '',
    photoPath: p.photoPath, createdAt: p.createdAt
  })));
}

function uid() {
  return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

// ---------- location ----------
let geoWatchId = null;
let bestAccuracy = Infinity;

function applyLocation(lat, lng, accuracy, source, labelExtra='') {
  myLat = lat; myLng = lng; myLocSource = source;
  if (typeof accuracy === 'number') bestAccuracy = Math.min(bestAccuracy, accuracy);
  const acc = (typeof accuracy === 'number') ? `±${Math.round(accuracy)}m` : '';
  const label = source === 'GPS' ? `GPS ${acc}`.trim() : (labelExtra || source);
  locStatus.textContent = label + (source !== 'GPS' ? ' (GPS nahi mila)' : '');
  const accEl = $('loc-accuracy'); if (accEl) accEl.textContent = label;
  mapLat = myLat; mapLng = myLng;
  syncMap(); renderAr();
}

function startGpsWatch() {
  if (!('geolocation' in navigator)) return;
  if (geoWatchId != null) { try { navigator.geolocation.clearWatch(geoWatchId); } catch {} }
  geoWatchId = navigator.geolocation.watchPosition(
    (pos) => {
      const acc = pos.coords.accuracy;
      // accept if first fix or better accuracy (or within reasonable range)
      if (myLocSource !== 'GPS' || typeof acc !== 'number' || acc <= bestAccuracy + 20) {
        applyLocation(pos.coords.latitude, pos.coords.longitude, acc, 'GPS');
      }
    },
    (err) => {
      console.warn('GPS watch error', err);
      const accEl = $('loc-accuracy');
      if (myLocSource !== 'GPS') {
        locStatus.textContent = 'GPS nahi mila (permission/on karo). IP approx try kar raha hoon...';
        if (accEl) accEl.textContent = 'GPS unavailable';
      }
    },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 2000 }
  );
}

function getBrowserLocation(timeoutMs = 12000) {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, source: 'GPS' }),
      (err) => { console.warn('getCurrentPosition failed', err); resolve(null); },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

async function getApproxLocation(silent) {
  if (!silent) locStatus.textContent = 'GPS location le rahe hain…';

  // 1) Real GPS first
  try {
    const gps = await getBrowserLocation(12000);
    if (gps && typeof gps.lat === 'number') {
      applyLocation(gps.lat, gps.lng, gps.accuracy, 'GPS');
      startGpsWatch();
      return true;
    }
  } catch (e) { console.warn('GPS failed', e); }

  // start watch anyway (may succeed later)
  startGpsWatch();

  // 2) IP fallback only if no GPS
  try {
    const r = await fetch('https://ipwho.is/?fields=success,latitude,longitude,city,region,country,ip');
    const j = await r.json();
    if (j && j.success && typeof j.latitude === 'number') {
      const place = [j.city, j.region].filter(Boolean).join(', ');
      if (myLocSource !== 'GPS') applyLocation(j.latitude, j.longitude, null, 'IP approx', place ? `Approx: ${place}` : 'Approx location');
      return myLocSource === 'GPS';
    }
  } catch (e) { console.warn('IP location failed', e); }

  try {
    const r = await fetch('https://ipapi.co/json/');
    const j = await r.json();
    if (j && typeof j.latitude === 'number') {
      const place = [j.city, j.region].filter(Boolean).join(', ');
      if (myLocSource !== 'GPS') applyLocation(j.latitude, j.longitude, null, 'IP approx', place ? `Approx: ${place}` : 'Approx location');
      return myLocSource === 'GPS';
    }
  } catch (e) { console.warn('ipapi fallback failed', e); }

  if (myLocSource !== 'GPS') {
    myLat = mapLat; myLng = mapLng; myLocSource = myLocSource || 'manual';
    locStatus.textContent = 'Exact GPS nahi mila. Location/GPS on karo aur Refresh dabao.';
    const accEl = $('loc-accuracy'); if (accEl) accEl.textContent = 'GPS unavailable';
    syncMap(); renderAr();
  }
  return false;
}

// ---------- camera ----------
async function startArCamera() {
  if (arStream) return;
  try {
    arStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    cam.srcObject = arStream;
    arEmptyText.textContent = pins.length ? 'Phone ko us direction me ghumao jahan pin hai' : 'Koi pin nahi. "Photo pin karo" se pehla pin banao.';
  } catch (e) {
    console.error('AR camera error', e);
    arEmptyText.textContent = 'Camera permission chahiye. App info me Camera allow karo, phir dobara try karo.';
    AG.ui.toast('Camera nahi chala: ' + (e.message || e.name));
  }
}
function stopArCamera() {
  if (arStream) { arStream.getTracks().forEach(t => t.stop()); arStream = null; cam.srcObject = null; }
}
async function startDropCamera() {
  if (dropStream || capturedPhotoData) return;
  try {
    dropStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    dropCam.srcObject = dropStream;
  } catch (e) {
    console.error('Drop camera error', e);
    $('drop-preview-hint').textContent = 'Camera permission chahiye (App info me allow karo).';
  }
}
function stopDropCamera() {
  if (dropStream) { dropStream.getTracks().forEach(t => t.stop()); dropStream = null; dropCam.srcObject = null; }
}

// ---------- orientation / compass ----------
function attachOrientation() {
  if (orientationHandlerAttached) return;
  orientationHandlerAttached = true;
  const handler = (e) => {
    let h = null;
    if (typeof e.webkitCompassHeading === 'number') {
      h = e.webkitCompassHeading; // iOS
    } else if (e.absolute === true || e.type === 'deviceorientationabsolute') {
      // Android: alpha is degrees around z axis. For absolute, 0 = north.
      if (typeof e.alpha === 'number') h = (360 - e.alpha) % 360;
    } else if (typeof e.alpha === 'number') {
      // non-absolute fallback
      h = (360 - e.alpha) % 360;
    }
    if (h !== null && !Number.isNaN(h)) {
      // adjust for screen orientation
      const so = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0);
      heading = (h + so + 360) % 360;
      hudHeading.textContent = Math.round(heading) + '° ' + bearingToCardinal(heading);
      radarSweep.style.transform = `rotate(${heading}deg)`;
      renderAr();
    }
  };
  // prefer absolute
  if ('ondeviceorientationabsolute' in window) {
    window.addEventListener('deviceorientationabsolute', handler, true);
  } else {
    window.addEventListener('deviceorientation', handler, true);
  }
  // iOS permission flow (harmless elsewhere)
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    // will be triggered by user gesture
    window._requestOrientationPermission = async () => {
      try { const p = await DeviceOrientationEvent.requestPermission(); return p; } catch { return 'denied'; }
    };
  }
}

function bearingToCardinal(deg) {
  const dirs = ['N','NE','E','SE','S','SW','W','NW'];
  return dirs[Math.round(deg / 45) % 8];
}

// ---------- geo math ----------
function toRad(d) { return d * Math.PI / 180; }
function toDeg(r) { return r * 180 / Math.PI; }
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = toRad(lat2-lat1);
  const dLon = toRad(lon2-lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}
function bearingBetween(lat1, lon1, lat2, lon2) {
  const dLon = toRad(lon2-lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1))*Math.sin(toRad(lat2)) - Math.sin(toRad(lat1))*Math.cos(toRad(lat2))*Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}
function angleDiff(a, b) {
  let d = ((a - b + 540) % 360) - 180;
  return d;
}
function formatDist(m) {
  if (m < 1000) return Math.round(m) + ' m';
  return (m/1000).toFixed(m < 10000 ? 2 : 1) + ' km';
}

// ---------- AR rendering ----------
let arImages = new Map(); // pinId -> Image

function getPinImage(pin) {
  if (arImages.has(pin.id)) return arImages.get(pin.id);
  const img = new Image();
  img.src = resolvePhotoSrc(pin);
  arImages.set(pin.id, img);
  return img;
}

function resolvePhotoSrc(pin) {
  if (pin.photoUrl) return pin.photoUrl;
  if (pin.photoPath) {
    try {
      const u = AG.fs.url(pin.photoPath);
      if (u) return u;
      // browser shim async case: load blob url and cache it
      if (AG.fs._idbGet) {
        AG.fs._idbGet(pin.photoPath).then(blob => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          pin.photoUrl = url;
          if (AG.fs._urlCache) AG.fs._urlCache.set(pin.photoPath, url);
          // refresh images that reference this path
          document.querySelectorAll(`img[data-pin="${pin.id}"]`).forEach(img => img.src = url);
          renderAr();
        }).catch(()=>{});
      }
      return '';
    } catch {}
  }
  return '';
}

function renderAr() {
  const w = overlay.clientWidth;
  const h = overlay.clientHeight;
  if (!w || !h) return;
  const dpr = window.devicePixelRatio || 1;
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (overlay.width !== bw || overlay.height !== bh) { overlay.width = bw; overlay.height = bh; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  hudCount.textContent = pins.length + (pins.length === 1 ? ' pin' : ' pins');
  renderRadar();

  if (!pins.length) {
    arEmpty.style.display = 'flex';
    arEmptyText.textContent = 'Koi pin nahi. "Photo pin karo" se pehla pin banao.';
    return;
  }
  if (myLat == null || myLng == null) {
    arEmpty.style.display = 'flex';
    arEmptyText.textContent = 'Location sync ho rahi hai… phir pins direction me dikhenge.';
    return;
  }
  if (heading == null) {
    arEmpty.style.display = 'flex';
    arEmptyText.textContent = 'Compass reading ka wait… phone ko thoda ghumao.';
    // still show nothing
  } else {
    arEmpty.style.display = 'none';
  }

  const fov = 65; // horizontal field of view degrees (approx phone camera)
  const visible = [];
  for (const pin of pins) {
    const dist = haversine(myLat, myLng, pin.lat, pin.lng);
    const brng = bearingBetween(myLat, myLng, pin.lat, pin.lng);
    const diff = angleDiff(brng, heading == null ? 0 : heading);
    if (Math.abs(diff) <= fov / 2 + 10) {
      visible.push({ pin, dist, brng, diff });
    }
  }
  visible.sort((a, b) => b.dist - a.dist); // far first

  for (const v of visible) {
    drawPinCard(v, w, h, fov);
  }

  if (heading != null && visible.length === 0) {
    // show nearest pin hint
    let nearest = null;
    for (const pin of pins) {
      const dist = haversine(myLat, myLng, pin.lat, pin.lng);
      const brng = bearingBetween(myLat, myLng, pin.lat, pin.lng);
      const diff = angleDiff(brng, heading);
      if (!nearest || dist < nearest.dist) nearest = { pin, dist, brng, diff };
    }
    if (nearest) {
      const arrow = nearest.diff > 0 ? '→ right' : '← left';
      const deg = Math.round(Math.abs(nearest.diff));
      $('ar-hint').textContent = `Nearest pin ${formatDist(nearest.dist)} door, ${deg}° ${arrow} ghumao`;
    }
  } else if (visible.length > 0) {
    $('ar-hint').textContent = `${visible.length} pin is direction me. Tap list se detail dekho.`;
  }
}

function drawPinCard(v, w, h, fov) {
  const { pin, dist, diff } = v;
  const x = (0.5 + (diff / fov)) * w;
  const bob = Math.sin(Date.now()/700 + (pin.lat*1000)) * 6;
  const yBase = h * 0.46;
  const y = yBase - Math.min(dist, 500) / 500 * 30 + bob;

  const maxW = w * 0.44;
  const minW = w * 0.24;
  const t = Math.max(0, Math.min(1, 1 - (dist / 300)));
  const cardW = minW + (maxW - minW) * t;
  const cardH = cardW * 1.22;
  const imgH = cardH * 0.72;
  const r = 14;

  ctx.save();
  ctx.translate(x, y);

  // glow
  ctx.shadowColor = 'rgba(124,255,203,0.35)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 0;
  roundRect(ctx, -cardW/2-2, -cardH/2-2, cardW+4, cardH+4, r+2);
  ctx.fillStyle = 'rgba(124,255,203,0.08)';
  ctx.fill();

  // card
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 8;
  roundRect(ctx, -cardW/2, -cardH/2, cardW, cardH, r);
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // image
  const img = getPinImage(pin);
  const pad = 6;
  const ix = -cardW/2 + pad;
  const iy = -cardH/2 + pad;
  const iw = cardW - pad*2;
  const ih = imgH - pad;
  ctx.save();
  roundRect(ctx, ix, iy, iw, ih, r-6);
  ctx.clip();
  if (img.complete && img.naturalWidth) {
    const scale = Math.max(iw / img.naturalWidth, ih / img.naturalHeight);
    const sw = img.naturalWidth * scale;
    const sh = img.naturalHeight * scale;
    ctx.drawImage(img, ix + (iw-sw)/2, iy + (ih-sh)/2, sw, sh);
  } else {
    ctx.fillStyle = '#d7e2dc';
    ctx.fillRect(ix, iy, iw, ih);
  }
  ctx.restore();

  // label
  ctx.fillStyle = '#17312b';
  ctx.font = 'bold ' + Math.max(10, cardW*0.085) + 'px sans-serif';
  ctx.textAlign = 'center';
  const label = (pin.note && pin.note.trim()) ? pin.note.trim() : 'Pinned photo';
  ctx.fillText(truncate(label, 18), 0, -cardH/2 + imgH + 16);

  // distance pill
  const distText = formatDist(dist) + ' door';
  ctx.font = Math.max(9, cardW*0.072) + 'px sans-serif';
  const tw = ctx.measureText(distText).width;
  roundRect(ctx, -tw/2-8, -cardH/2 + imgH + 24, tw+16, 18, 9);
  ctx.fillStyle = 'rgba(14,124,102,0.10)';
  ctx.fill();
  ctx.fillStyle = '#0E7C66';
  ctx.fillText(distText, 0, -cardH/2 + imgH + 37);

  // anchor line
  ctx.beginPath();
  ctx.moveTo(0, cardH/2);
  ctx.lineTo(0, cardH/2 + 18);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, cardH/2 + 20, 4, 0, Math.PI*2);
  ctx.fillStyle = '#7CFFCB';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.restore();
}

function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w/2, h/2);
  c.beginPath();
  c.moveTo(x+r, y);
  c.arcTo(x+w, y, x+w, y+h, r);
  c.arcTo(x+w, y+h, x, y+h, r);
  c.arcTo(x, y+h, x, y, r);
  c.arcTo(x, y, x+w, y, r);
  c.closePath();
}
function truncate(s, n) { return s.length > n ? s.slice(0, n-1) + '…' : s; }

function renderRadar() {
  radarPins.innerHTML = '';
  if (myLat == null || myLng == null) return;
  const R = 30; // radius px
  const maxDist = 200; // meters represented by radius
  for (const pin of pins) {
    const dist = haversine(myLat, myLng, pin.lat, pin.lng);
    const brng = bearingBetween(myLat, myLng, pin.lat, pin.lng);
    // relative to heading? show in north-up frame but rotate sweep shows heading; easier show north-up dots
    const rel = toRad(brng); // north-up
    const r = Math.min(1, dist / maxDist) * (R - 6);
    const cx = 37 + Math.sin(rel) * r;
    const cy = 37 - Math.cos(rel) * r;
    const dot = document.createElement('div');
    dot.className = 'radar-pin-dot';
    dot.style.left = cx + 'px';
    dot.style.top = cy + 'px';
    radarPins.appendChild(dot);
  }
}

// ---------- map (simple OSM tile viewer) ----------
function lon2tile(lon, z) { return (lon + 180) / 360 * Math.pow(2, z); }
function lat2tile(lat, z) {
  const rad = toRad(lat);
  return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * Math.pow(2, z);
}
function tile2lon(x, z) { return x / Math.pow(2, z) * 360 - 180; }
function tile2lat(y, z) {
  const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z);
  return toDeg(Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))));
}

function syncMap() {
  const img = $('map-tile');
  const z = mapZoom;
  const tx = lon2tile(mapLng, z);
  const ty = lat2tile(mapLat, z);
  const tileX = Math.floor(tx);
  const tileY = Math.floor(ty);
  const fracX = tx - tileX;
  const fracY = ty - tileY;
  const max = Math.pow(2, z) - 1;
  const tX = Math.max(0, Math.min(max, tileX));
  const tY = Math.max(0, Math.min(max, tileY));
  const s = ['a','b','c'][Math.abs(tX + tY) % 3];
  img.onerror = () => {
    img.onerror = null;
    img.style.background = '#d7e6d9';
    img.style.outline = '1px solid #b7cabb';
    img.alt = 'Map tile load nahi hua (network permission/check karein). Drag karke location set kar sakte ho.';
  };
  img.src = `https://${s}.tile.openstreetmap.org/${z}/${tX}/${tY}.png`;
  const wrap = $('map-inner');
  const W = wrap.clientWidth || 300;
  const H = wrap.clientHeight || 220;
  const left = W/2 - fracX * 256;
  const top = H/2 - fracY * 256;
  img.style.left = left + 'px';
  img.style.top = top + 'px';
  img.style.transform = 'none';
  $('map-coords').textContent = `Lat: ${mapLat.toFixed(6)} , Lng: ${mapLng.toFixed(6)}`;
  // persist last map position
  try { AG.storage.set('lastLoc', { lat: mapLat, lng: mapLng, zoom: mapZoom }); } catch {}
}

function shiftMapByPixels(dx, dy) {
  const z = mapZoom;
  const worldPx = 256 * Math.pow(2, z);
  const tx = lon2tile(mapLng, z) - dx / 256;
  const ty = lat2tile(mapLat, z) - dy / 256;
  mapLng = tile2lon(tx, z);
  mapLat = tile2lat(ty, z);
  // clamp
  mapLat = Math.max(-85, Math.min(85, mapLat));
  if (mapLng > 180) mapLng -= 360;
  if (mapLng < -180) mapLng += 360;
  syncMap();
}

function setupMap() {
  // Map is locked (no manual pan) to prevent fake pin placement.
  $('map-zoom-in').addEventListener('click', () => { mapZoom = Math.min(19, mapZoom + 1); syncMap(); });
  $('map-zoom-out').addEventListener('click', () => { mapZoom = Math.max(3, mapZoom - 1); syncMap(); });
  window.addEventListener('resize', () => { if (!$('page-drop').classList.contains('screen-hidden')) syncMap(); });
}

// ---------- drop / save ----------
async function capturePhoto() {
  const video = dropCam;
  if (!dropStream || !video.videoWidth) {
    AG.ui.toast('Camera ready nahi hai.');
    return;
  }
  const canvas = $('capture-canvas');
  const maxW = 1280;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.min(1, maxW / vw);
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  const c = canvas.getContext('2d');
  c.drawImage(video, 0, 0, canvas.width, canvas.height);
  capturedPhotoData = canvas.toDataURL('image/jpeg', 0.82);
  $('drop-photo').src = capturedPhotoData;
  $('drop-preview').classList.add('has-photo');
  $('btn-retake').style.display = 'inline-flex';
  $('btn-capture').innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-3px;margin-right:6px"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>Photo lo';
  // stop drop camera to save battery
  stopDropCamera();
  AG.device.haptic('light');
}

function retakePhoto() {
  capturedPhotoData = null;
  $('drop-photo').src = '';
  $('drop-preview').classList.remove('has-photo');
  $('btn-retake').style.display = 'none';
  startDropCamera();
}

function dataURLToArrayBuffer(dataURL) {
  const parts = dataURL.split(',');
  const b64 = parts[1];
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function savePin() {
  if (!capturedPhotoData) {
    AG.ui.toast('Pehle photo lo.');
    return;
  }
  // Pin location is locked to current (auto) location to prevent fake placement.
  const pinLat = (typeof myLat === 'number') ? myLat : mapLat;
  const pinLng = (typeof myLng === 'number') ? myLng : mapLng;
  if (typeof pinLat !== 'number' || typeof pinLng !== 'number') {
    AG.ui.toast('Location available nahi hai. "Location refresh karo" dabao.');
    return;
  }
  const btn = $('btn-save-pin');
  btn.disabled = true;
  btn.textContent = 'Save ho raha hai…';
  try {
    await AG.fs.mkdir('data/photos');
    const id = uid();
    const photoPath = `data/photos/${id}.jpg`;
    const buf = dataURLToArrayBuffer(capturedPhotoData);
    await AG.fs.write(photoPath, buf);
    const note = $('pin-note').value.trim();
    const pin = {
      id,
      lat: pinLat,
      lng: pinLng,
      note,
      photoPath,
      createdAt: new Date().toISOString()
    };
    pins.unshift(pin);
    savePins();
    // warm image cache
    pin.photoUrl = resolvePhotoSrc(pin);
    getPinImage(pin);

    AG.device.haptic('success');
    AG.ui.toast('Pin save ho gayi!');
    // reset form
    capturedPhotoData = null;
    $('drop-photo').src = '';
    $('drop-preview').classList.remove('has-photo');
    $('btn-retake').style.display = 'none';
    $('pin-note').value = '';
    showPage('ar');
  } catch (e) {
    console.error('Save pin error', e);
    AG.ui.toast('Save nahi hua: ' + (e.message || e));
  } finally {
    btn.disabled = false;
    btn.textContent = 'Pin save karo';
  }
}

// ---------- pins list / sheet ----------
function renderPinsList() {
  const list = $('pins-list');
  const empty = $('pins-empty');
  list.innerHTML = '';
  if (!pins.length) { empty.style.display = 'block'; return; }
  empty.style.display = 'none';
  for (const pin of pins) {
    const item = document.createElement('div');
    item.className = 'pin-item';

    const img = document.createElement('img');
    img.className = 'pin-thumb';
    img.alt = 'Pin photo';
    img.dataset.pin = pin.id;
    img.src = resolvePhotoSrc(pin);
    item.appendChild(img);

    const info = document.createElement('div');
    info.className = 'pin-info';
    const title = document.createElement('p');
    title.className = 'pin-title';
    title.textContent = pin.note && pin.note.trim() ? pin.note.trim() : 'Pinned photo';
    const meta = document.createElement('p');
    meta.className = 'pin-meta';
    const dist = (myLat != null && myLng != null) ? formatDist(haversine(myLat, myLng, pin.lat, pin.lng)) + ' door · ' : '';
    const date = formatDate(pin.createdAt);
    meta.textContent = `${dist}${date}\n${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`;
    info.appendChild(title);
    info.appendChild(meta);
    item.appendChild(info);

    const btn = document.createElement('button');
    btn.className = 'pin-open';
    btn.textContent = 'Open';
    btn.addEventListener('click', () => openPinSheet(pin.id));
    item.appendChild(btn);

    list.appendChild(item);
  }
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return ''; }
}

function openPinSheet(id) {
  const pin = pins.find(p => p.id === id);
  if (!pin) return;
  activePinId = id;
  const simg = $('sheet-img'); simg.dataset.pin = pin.id; simg.src = resolvePhotoSrc(pin);
  $('sheet-title').textContent = pin.note && pin.note.trim() ? pin.note.trim() : 'Pinned photo';
  const dist = (myLat != null && myLng != null) ? formatDist(haversine(myLat, myLng, pin.lat, pin.lng)) + ' door · ' : '';
  $('sheet-meta').textContent = `${dist}${formatDate(pin.createdAt)} · ${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`;
  $('sheet-note').textContent = pin.note && pin.note.trim() ? pin.note : '';
  $('sheet-note').style.display = (pin.note && pin.note.trim()) ? 'block' : 'none';
  $('sheet-backdrop').classList.add('show');
}
function closePinSheet() {
  $('sheet-backdrop').classList.remove('show');
  activePinId = null;
}

async function deleteActivePin() {
  const pin = pins.find(p => p.id === activePinId);
  if (!pin) return;
  const ok = await AG.ui.confirm({
    title: 'Pin delete karein?',
    message: 'Ye photo pin hamesha ke liye hat jayegi.',
    ok: 'Delete',
    cancel: 'Cancel',
    destructive: true
  });
  if (!ok) return;
  pins = pins.filter(p => p.id !== pin.id);
  savePins();
  // try to delete photo file
  try { if (pin.photoPath) await AG.fs.delete(pin.photoPath); } catch (e) { console.warn('delete photo failed', e); }
  closePinSheet();
  renderPinsList();
  renderAr();
  AG.ui.toast('Pin delete ho gayi.');
}

async function exportPin(pin) {
  try {
    // read photo as base64
    let photoData = null;
    if (pin.photoPath) {
      try { photoData = await AG.fs.read(pin.photoPath, { encoding: 'base64' }); } catch (e) { console.warn('read photo for export failed', e); }
    }
    const payload = {
      type: 'jagah-pin',
      version: 1,
      pin: {
        id: pin.id,
        lat: pin.lat,
        lng: pin.lng,
        note: pin.note || '',
        createdAt: pin.createdAt,
        photoBase64: photoData,
        photoMime: 'image/jpeg'
      }
    };
    await AG.fs.mkdir('data/exports');
    const safeName = 'jagah-pin-' + (pin.id || Date.now()) + '.json';
    const exportPath = 'data/exports/' + safeName;
    await AG.fs.write(exportPath, JSON.stringify(payload));
    // share as file
    try {
      await AG.intent.send({
        action: 'share',
        path: exportPath,
        type: 'application/json',
        title: 'Jagah pin',
        text: 'Jagah AR pin: ' + (pin.note || 'Pinned photo')
      });
      AG.ui.toast('Export ready. Share sheet khul gaya.');
    } catch (e) {
      // fallback: just inform
      console.warn('intent share failed', e);
      AG.ui.toast('Pin export ho gayi: ' + exportPath);
    }
  } catch (e) {
    console.error('Export failed', e);
    AG.ui.toast('Export nahi hua: ' + (e.message || e));
  }
}

async function importPin() {
  try {
    const picked = await AG.fs.pick({ accept: ['application/json', '.json', 'text/*'], multiple: false });
    if (!picked || !picked.length) return;
    const file = picked[0];
    const text = await AG.fs.read(file.path, { encoding: 'utf8' });
    const payload = JSON.parse(text);
    if (!payload || payload.type !== 'jagah-pin' || !payload.pin) {
      AG.ui.toast('Ye Jagah pin file nahi hai.');
      return;
    }
    const p = payload.pin;
    if (typeof p.lat !== 'number' || typeof p.lng !== 'number') {
      AG.ui.toast('Pin file me location missing hai.');
      return;
    }
    const id = uid();
    let photoPath = null;
    if (p.photoBase64) {
      await AG.fs.mkdir('data/photos');
      photoPath = `data/photos/${id}.jpg`;
      // decode base64 to bytes
      const bin = atob(p.photoBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      await AG.fs.write(photoPath, bytes.buffer);
    }
    const pin = {
      id,
      lat: p.lat,
      lng: p.lng,
      note: (p.note || '').toString().slice(0, 120),
      photoPath,
      createdAt: p.createdAt || new Date().toISOString()
    };
    pins.unshift(pin);
    savePins();
    renderPinsList();
    renderAr();
    AG.ui.toast('Pin import ho gayi!');
  } catch (e) {
    console.error('Import failed', e);
    AG.ui.toast('Import nahi hua: ' + (e.message || e));
  }
}

// ---------- wiring & init ----------
function parseVersionCode(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const parts = v.trim().split('.');
    if (parts.every(p => /^\d+$/.test(p))) {
      return (parseInt(parts[0]||0,10))*1000000 + (parseInt(parts[1]||0,10))*1000 + (parseInt(parts[2]||0,10));
    }
  }
  return 0;
}

async function checkUpdate(manual = true) {
  try {
    if (manual) AG.ui.toast('Update check ho raha hai...');
    const r = await fetch(UPDATE_MANIFEST_URL, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const m = await r.json();
    const remoteCode = typeof m.version_code === 'number' ? m.version_code : parseVersionCode(m.version);
    const remoteVersion = m.version || String(remoteCode);
    const url = m.url || RELEASES_URL;
    const apkUrl = m.apk_url || null;
    if (remoteCode > APP_VERSION_CODE) {
      const ok = await AG.ui.confirm({
        title: 'Update available',
        message: `Naya version v${remoteVersion} mil gaya hai (aapke paas v${APP_VERSION}). Abhi update install karein?`,
        ok: 'Update',
        cancel: 'Baad me'
      });
      if (ok) {
        if (window.JagahAndroid && apkUrl) {
          AG.ui.toast('APK download shuru ho raha hai...');
          window.JagahAndroid.downloadAndInstall(apkUrl);
        } else if (window.JagahAndroid && url) {
          // fallback: open release page only if no direct apk url
          await AG.device.openUrl(apkUrl || url);
        } else {
          await AG.device.openUrl(apkUrl || url);
        }
      }
      return { update: true, remoteVersion };
    } else {
      if (manual) AG.ui.toast(`Aap latest version par ho (v${APP_VERSION}).`);
      return { update: false };
    }
  } catch (e) {
    console.warn('update check failed', e);
    if (manual) {
      AG.ui.toast('Update check fail hua. Internet check karo.');
    }
    return { error: String(e) };
  }
}

function wire() {
  async function goDrop() {
    if (window._requestOrientationPermission) {
      try { await window._requestOrientationPermission(); } catch {}
    }
    retakePhoto();
    showPage('drop');
    await getApproxLocation(false);
    if (myLat != null && myLng != null) { mapLat = myLat; mapLng = myLng; syncMap(); }
    else { syncMap(); }
  }
  $('btn-drop').addEventListener('click', goDrop);
  $('btn-pins').addEventListener('click', () => showPage('pins'));
  $('nav-ar').addEventListener('click', () => showPage('ar'));
  $('nav-drop').addEventListener('click', goDrop);
  $('nav-pins').addEventListener('click', () => showPage('pins'));
  $('drop-back').addEventListener('click', () => { retakePhoto(); showPage('ar'); });
  $('pins-back').addEventListener('click', () => showPage('ar'));

  $('btn-capture').addEventListener('click', capturePhoto);
  $('btn-retake').addEventListener('click', retakePhoto);
  $('btn-save-pin').addEventListener('click', savePin);

  $('btn-refresh-loc').addEventListener('click', async () => {
    AG.device.haptic('selection');
    await getApproxLocation(false);
    AG.ui.toast('Location update ho gayi.');
  });
  $('btn-use-ip').addEventListener('click', async () => {
    await getApproxLocation(false);
    if (myLat != null && myLng != null) { mapLat = myLat; mapLng = myLng; syncMap(); AG.ui.toast('Location refresh ho gayi.'); }
  });

  $('btn-import').addEventListener('click', importPin);
  $('btn-update').addEventListener('click', () => checkUpdate(true));
  const vEl = $('app-version'); if (vEl) vEl.textContent = 'v' + APP_VERSION;

  $('sheet-close').addEventListener('click', closePinSheet);
  $('sheet-backdrop').addEventListener('click', (e) => { if (e.target === $('sheet-backdrop')) closePinSheet(); });
  $('sheet-delete').addEventListener('click', deleteActivePin);
  $('sheet-export').addEventListener('click', () => {
    const pin = pins.find(p => p.id === activePinId);
    if (pin) exportPin(pin);
  });

  // back handling
  AG.onBack(() => {
    if ($('sheet-backdrop').classList.contains('show')) { closePinSheet(); return true; }
    if (!$('page-pins').classList.contains('screen-hidden')) { showPage('ar'); return true; }
    if (!$('page-drop').classList.contains('screen-hidden')) { retakePhoto(); showPage('ar'); return true; }
    return false; // let system handle (exit / background)
  });

  // re-render on resize (overlay canvas)
  window.addEventListener('resize', () => renderAr());
  // animate floating cards
  function arLoop(){
    if (!$('page-ar').classList.contains('screen-hidden')) renderAr();
    requestAnimationFrame(arLoop);
  }
  requestAnimationFrame(arLoop);
  // when returning to app
  AG.on('resume', () => { if (!$('page-ar').classList.contains('screen-hidden')) { startArCamera(); renderAr(); } });
  AG.on('pause', () => { /* keep streams? stop to save battery */ stopArCamera(); stopDropCamera(); });
}

async function ensurePermissions() {
  try {
    const net = AntiGem.permissions.query('network');
    if (net !== 'granted' && net !== 'undeclared') {
      await AntiGem.permissions.request('network');
    }
  } catch (e) { console.warn('permission request failed', e); }
}

async function init() {
  wire();
  setupMap();
  attachOrientation();
  renderAr();

  await ensurePermissions();

  // load photo URLs for existing pins
  for (const pin of pins) {
    pin.photoUrl = resolvePhotoSrc(pin);
  }

  // location
  await getApproxLocation(true);
  // default map to location
  if (myLat != null && myLng != null) { mapLat = myLat; mapLng = myLng; syncMap(); }
  else { syncMap(); }

  // start camera for AR
  await startArCamera();
  renderAr();

  // PWA service worker (browser)
  if ('serviceWorker' in navigator && !window.AntiGem) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // silent OTA check
  setTimeout(() => { checkUpdate(false).catch(() => {}); }, 1500);
}

init().catch(e => {
  console.error('Init error', e);
  AG.ui.toast('App start error: ' + (e.message || e));
});

// debug hook
window.__jagah = {
  getPins: () => pins,
  getState: () => ({ myLat, myLng, heading, mapLat, mapLng, pins: pins.length }),
  saveTestPin: async (lat, lng, note) => {
    mapLat = lat; mapLng = lng;
    // create a test photo
    const c = document.getElementById('capture-canvas');
    c.width = 400; c.height = 500;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0,0,0,500);
    grad.addColorStop(0,'#2d8a6e'); grad.addColorStop(1,'#163a30');
    g.fillStyle = grad; g.fillRect(0,0,400,500);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.font = 'bold 28px sans-serif'; g.fillText('Jagah Pin', 120, 220);
    g.font = '16px sans-serif'; g.fillText(note || 'Test pin', 140, 260);
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.font = '13px sans-serif'; g.fillText(lat.toFixed(5)+', '+lng.toFixed(5), 110, 300);
    capturedPhotoData = c.toDataURL('image/jpeg', 0.85);
    await savePin();
  }
};
