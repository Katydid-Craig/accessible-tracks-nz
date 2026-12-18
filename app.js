/* Accessible Tracks NZ. Plain JavaScript, no build step. */
(() => {
'use strict';
const C = window.AT_CONFIG;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LIST_MAX = 100;
const NEAR = 500; // metres: "nearby" for toilets and parking
const ISSUES = ['It has steps, steep or rough sections not shown here', 'The track is closed or damaged', 'The toilet or parking details are wrong',
  'The location on the map is wrong', 'It should be listed as wheelchair accessible', 'Something else'];
const FEEDBACK = ['A suggestion or idea', 'Something is not working', 'Hard to use or read', 'Thanks or praise', 'Something else'];
// International symbol of access, drawn simply so it works without an icon font
const WC_SVG = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false"><circle cx="11" cy="3.6" r="2.2" fill="currentColor"/><path d="M10 7.2v6h5.3l2.6 5.2 2.1-1-3.1-6.2H12.3V11h4v-2h-4V7.2z" fill="currentColor"/><path d="M8.3 10.3a6 6 0 1 0 8.4 7.6l-1.9-.8a4 4 0 1 1-5.7-5z" fill="currentColor"/></svg>';

/* ---------- helpers ---------- */
const dist = (a, b, c, d) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.round(Math.sqrt(x * x + y * y) * 6371000); };
const fmtD = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km';
const fmtLen = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
const pct = (x, t) => Math.round(100 * x / t);
const tierWord = t => t.tier === 'wc' ? 'Wheelchair accessible' : 'Easy walk';
const hasAccToilet = t => t.accToilet && t.accToilet.d <= NEAR;
const hasMobPark = t => t.mobPark && t.mobPark.d <= NEAR;
const isClosed = t => t.status === 'closed';
const TYPE = { 'Loop': 'Loop', 'One way': 'One way', 'Return via same track': 'Return the same way' };

/* ---------- state ---------- */
const S = { q: '', wc: true, easy: false, toilet: false, park: false, open: false, len: 0, me: null, sel: null };
let DATA = [], byId = new Map(), map, cluster, lineLayer, extras, renderer, markers = new Map(), meMk, tapping = false, reportFor = null, opener = null, info = {};

function pass(t) {
  if (!(S.wc && t.tier === 'wc') && !(S.easy && t.tier === 'easy')) return false;
  if (S.toilet && !hasAccToilet(t)) return false;
  if (S.park && !hasMobPark(t)) return false;
  if (S.open && isClosed(t)) return false;
  if (S.len && t.len > S.len) return false;
  if (S.q) {
    const h = t._h || (t._h = [t.name, t.intro].join(' ').toLowerCase());
    if (!S.q.split(/\s+/).every(w => h.includes(w))) return false;
  }
  return true;
}

/* ---------- rendering ---------- */
function applyFilters(fit) {
  const vis = DATA.filter(pass);
  cluster.clearLayers();
  cluster.addLayers(vis.map(t => markers.get(t.id)));
  if (fit && S.q && vis.length) map.fitBounds(L.latLngBounds(vis.map(t => t.s)).pad(0.2), { maxZoom: 14 });
  S.vis = vis;
  drawLines(); renderList();
}
// Track lines are drawn once zoomed in, for the tracks in view
function drawLines() {
  if (!map || !S.vis) return;
  lineLayer.clearLayers();
  const z = map.getZoom(), b = map.getBounds().pad(0.3);
  const show = z >= 12 ? S.vis.filter(t => b.contains(t.s)) : [];
  const sel = S.sel != null ? byId.get(S.sel) : null;
  if (sel && !show.includes(sel)) show.push(sel);
  for (const t of show) {
    const on = t.id === S.sel;
    const pl = L.polyline(t.lines, { renderer, color: on ? '#ff8a00' : t.tier === 'wc' ? '#1d6b4f' : '#7a5c00', weight: on ? 7 : 4, opacity: on ? 1 : .8, dashArray: isClosed(t) ? '6 8' : null });
    pl.on('click', () => openTrack(t.id, 'marker'));
    lineLayer.addLayer(pl);
    if (on) pl.bringToFront();
  }
}
function renderList() {
  if (!map || !S.vis) return;
  const b = map.getBounds(), c = map.getCenter();
  const ref = S.me || [c.lat, c.lng];
  let v = S.q ? S.vis.slice() : S.vis.filter(t => b.contains(t.s));
  v.forEach(t => t.d = dist(ref[0], ref[1], t.s[0], t.s[1]));
  v.sort((a, b) => a.d - b.d);
  const total = v.length, where = S.q ? 'matching your search' : 'in the map area';
  $('count').textContent = total ? `${total} track${total === 1 ? '' : 's'} ${where}, nearest to ${S.me ? 'you' : 'the map centre'} first`
    : !S.wc && !S.easy ? 'Choose "Wheelchair accessible" or "Easy walks" to see tracks.' : `No tracks ${where}. Try zooming out or changing filters.`;
  v = v.slice(0, LIST_MAX);
  const ae = document.activeElement, keep = $('list').contains(ae) ? ae.dataset.id : null;
  $('list').innerHTML = v.map(t => {
    const sub = [fmtLen(t.len), t.time, fmtD(t.d) + ' away'].filter(Boolean).join(' · ');
    const tags = [hasAccToilet(t) ? 'Accessible toilet' : '', hasMobPark(t) ? 'Mobility parking' : ''].filter(Boolean).join(' · ');
    return `<li><button type="button" data-id="${esc(t.id)}" aria-current="${S.sel === t.id}"><span class="badge ${t.tier}" aria-hidden="true">${t.tier === 'wc' ? WC_SVG : 'E'}</span><span><span class="t1">${esc(t.name)}</span><span class="t2">${esc(sub)}</span>${tags ? `<span class="t2 okc">${esc(tags)}</span>` : ''}</span><span class="lim"><span class="vh">${esc(tierWord(t))}. </span>${isClosed(t) ? '<small class="warnc">Closed</small>' : t.status === 'part' ? '<small class="warnc">Part closed</small>' : ''}</span></button></li>`;
  }).join('') + (total > LIST_MAX ? `<li class="more">Showing the nearest ${LIST_MAX} of ${total}. Zoom in to narrow the list.</li>` : '');
  if (keep) $('list').querySelector(`button[data-id="${CSS.escape(keep)}"]`)?.focus({ preventScroll: true });
}
function surfaceText(o) {
  const parts = Object.entries(o.surf).filter(([k]) => k !== 'Not recorded').sort((a, b) => b[1] - a[1]);
  if (!parts.length) return null;
  const known = parts.reduce((s, x) => s + x[1], 0);
  return parts.slice(0, 3).map(([k, v]) => `${k} ${pct(v, known)}%`).join(', ');
}
function detailRows(t) {
  const rows = [];
  rows.push(['DOC grade', t.tier === 'wc' ? (t.grade === 'Easiest' ? 'Easy access: suitable for wheelchairs' : 'Wheelchair accessible in DOC\'s track records') : 'Easy: well formed, but may have steps']);
  if (t.tier === 'wc' && t.grade === 'Easy') rows.push(['Note', 'DOC\'s website grades this walk Easy (may have steps), but its track records list it as wheelchair accessible.']);
  rows.push(['Status', t.status === 'closed' ? 'Closed (DOC records)' : t.status === 'part' ? 'Part of this track is closed (DOC records)' : t.status === 'open' ? 'Open (DOC records)' : 'Check DOC alerts']);
  rows.push(['Length', fmtLen(t.len) + (t.type === 'Return via same track' ? ' each way' : '')]);
  if (t.type) rows.push(['Route', TYPE[t.type] || t.type]);
  if (t.time) rows.push(['Time', t.time + ' (DOC estimate for walkers)']);
  const o = t.osm;
  if (o) {
    const s = surfaceText(o);
    rows.push(['Surface', s ? `${s} (of the ${pct(Object.entries(o.surf).filter(([k]) => k !== 'Not recorded').reduce((a, x) => a + x[1], 0), t.len) > 95 ? 'whole' : 'mapped part of the'} track)` : 'Not recorded']);
    rows.push(['Steps', o.steps ? `Yes: about ${fmtLen(o.steps)} mapped as steps` : 'None mapped']);
    const wcBits = [o.wcYes ? `${fmtLen(o.wcYes)} yes` : '', o.wcLimited ? `${fmtLen(o.wcLimited)} limited` : '', o.wcNo ? `${fmtLen(o.wcNo)} no` : ''].filter(Boolean);
    if (wcBits.length) rows.push(['Mapped wheelchair access', wcBits.join(', ')]);
    if (o.incl != null) rows.push(['Steepest recorded slope', o.incl + '%']);
    if (o.width != null) rows.push(['Narrowest recorded width', o.width + ' m']);
  } else rows.push(['Surface', 'Not recorded in OpenStreetMap']);
  const tl = t.toilet, at = t.accToilet;
  if (at && at.d <= NEAR) rows.push(['Accessible toilet', `${fmtD(at.d)} from the track${at.name ? ' (' + at.name + ')' : ''}${at.inside ? ', inside a building' : ''}`]);
  else if (tl) rows.push(['Toilet', `${fmtD(tl.d)} from the track, wheelchair access ${tl.wc === 'no' ? 'marked as no' : tl.wc === 'limited' ? 'limited' : 'not recorded'}${at ? `. Accessible toilet ${fmtD(at.d)} away` : ''}`]);
  else rows.push(['Toilet', at ? `Accessible toilet ${fmtD(at.d)} away` : 'None recorded in OpenStreetMap within 500 m']);
  rows.push(['Mobility parking', t.mobPark ? `${fmtD(t.mobPark.d)} from the track${t.mobPark.n ? `, ${t.mobPark.n} space${t.mobPark.n === 1 ? '' : 's'}` : ''}` : 'None recorded in OpenStreetMap within 500 m']);
  if (t.dogs) rows.push(['Dogs', t.dogs.replace(/ -hunting$/, ' (hunting)')]);
  return rows;
}
function flagsOf(t) {
  const f = [];
  if (t.osm?.steps && t.tier === 'wc') f.push('OpenStreetMap shows steps on or next to this track. There may be a step-free way round, but check before you go.');
  if (t.osm?.wcNo) f.push('Part of this track is mapped in OpenStreetMap as not wheelchair accessible.');
  if (t.osm?.incl >= 8) f.push(`OpenStreetMap records a slope of ${t.osm.incl}% on part of this track (steeper than 1 in 12).`);
  if (isClosed(t)) f.push('DOC records this track as closed.');
  return f;
}
function showExtras(t) {
  extras.clearLayers();
  const add = (ll, cls, txt, title) => ll && extras.addLayer(L.marker(ll, { icon: L.divIcon({ className: '', html: `<div class="xpin ${cls}">${txt}</div>`, iconSize: [26, 26] }), title, keyboard: false, interactive: false }));
  if (t.accToilet && t.accToilet.d <= 1000) add(t.accToilet.ll, 'wc', 'WC', 'Accessible toilet');
  if (t.toilet && t.toilet !== t.accToilet && t.toilet.ll + '' !== (t.accToilet?.ll || '') + '') add(t.toilet.ll, 'tl', 'WC', 'Toilet, wheelchair access not recorded');
  if (t.mobPark) add(t.mobPark.ll, 'mp', 'P', 'Mobility parking');
}
function openTrack(id, how) {
  const t = byId.get(String(id)); if (!t) return;
  S.sel = t.id;
  opener = how === 'list' || how === 'marker' ? { how, id: t.id } : null;
  const c = $('card');
  const dir = `https://www.google.com/maps/dir/?api=1&destination=${t.s[0]},${t.s[1]}`;
  const thumb = t.thumb && /^https:\/\/www\.doc\.govt\.nz\//.test(t.thumb) ? `<img class="thumb" src="${esc(t.thumb)}" alt="" loading="lazy">` : '';
  c.innerHTML = `<button class="x" type="button" aria-label="Close details">×</button><h2 tabindex="-1">${esc(t.name)}</h2>
   <div class="tier ${t.tier}">${t.tier === 'wc' ? WC_SVG : ''}${esc(tierWord(t))}</div>
   ${S.me ? `<div class="muted">${fmtD(dist(S.me[0], S.me[1], t.s[0], t.s[1]))} from you (straight line)</div>` : ''}
   ${thumb}${t.intro ? `<p class="intro">${esc(t.intro)}</p>` : ''}
   ${flagsOf(t).map(f => `<p class="flag">${esc(f)}</p>`).join('')}
   <dl>${detailRows(t).map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>
   <div class="acts">${t.url ? `<a class="btn" href="${esc(t.url)}" target="_blank" rel="noopener">DOC page and alerts</a>` : ''}<a class="btn ${t.url ? 's' : ''}" href="${dir}" target="_blank" rel="noopener">Directions</a><button class="btn s" type="button" id="share">Share</button><button class="btn s" type="button" id="report">Report a problem</button></div>
   <p class="note plan">A starting point for planning, not a guarantee. Check DOC's page, go with what you know works for you and your helpers, and turn back if it doesn't feel safe. <a href="#about">More</a></p>
   <p class="note">${t.src === 'web' ? 'DOC website walk' : 'DOC track record'}${t.flocs?.length ? ' · DOC track ' + esc(t.flocs.join(', ')) : ''}${t.osm ? ' · surface and facilities from OpenStreetMap' : ''}. Directions go to the track point nearest the parking, or to the start.</p>`;
  c.classList.add('on');
  c.querySelector('.x').onclick = closeTrack;
  c.querySelector('.thumb')?.addEventListener('error', e => e.target.remove());
  $('report').onclick = () => openReport(t);
  $('share').onclick = () => share(t);
  showExtras(t);
  // Fit the whole track in view, leaving room for the details card at the bottom
  const pad = Math.min(c.offsetHeight + 20, map.getSize().y * 0.6);
  map.fitBounds(L.latLngBounds(t.lines.flat()), { paddingTopLeft: [30, 30], paddingBottomRight: [30, pad], maxZoom: 17, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches });
  try { history.replaceState(null, '', '#track-' + t.id); } catch (e) {}
  document.querySelectorAll('.pin.sel').forEach(e => e.classList.remove('sel'));
  markers.get(t.id).getElement()?.firstChild?.classList.add('sel');
  if (how === 'list' && innerWidth <= 820) $('mapwrap').scrollIntoView({ block: 'start' });
  drawLines(); renderList();
  // Move keyboard and screen reader focus to the details so people don't lose their place
  if (how !== 'hash') c.querySelector('h2').focus({ preventScroll: true });
}
function closeTrack(restore = true) {
  const back = restore && ($('card').contains(document.activeElement) || document.activeElement === document.body) ? opener : null;
  S.sel = null; $('card').classList.remove('on'); opener = null; extras.clearLayers();
  document.querySelectorAll('.pin.sel').forEach(e => e.classList.remove('sel'));
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  drawLines(); renderList();
  if (back?.how === 'list') $('list').querySelector(`button[data-id="${CSS.escape(back.id)}"]`)?.focus();
  else if (back?.how === 'marker') markers.get(back.id)?.getElement()?.focus();
}
async function share(t) {
  const url = location.origin + location.pathname + '#track-' + t.id;
  const text = `${tierWord(t)} track: ${t.name}`;
  try { if (navigator.share) { await navigator.share({ title: text, url }); return; } await navigator.clipboard.writeText(text + ' ' + url); $('share').textContent = 'Link copied'; }
  catch (e) { if (e.name !== 'AbortError') $('share').textContent = 'Could not share'; }
}

/* ---------- near me ---------- */
function nearMe() {
  if (!navigator.geolocation) { alertLine('Your browser cannot share your location.'); return; }
  $('near').textContent = 'Finding you…';
  navigator.geolocation.getCurrentPosition(p => {
    S.me = [p.coords.latitude, p.coords.longitude];
    if (meMk) map.removeLayer(meMk);
    meMk = L.marker(S.me, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [20, 20] }), keyboard: false, title: 'You are here', zIndexOffset: 1000 }).addTo(map);
    // Zoom out until a few tracks are in view
    const vis = (S.vis || []).map(t => dist(S.me[0], S.me[1], t.s[0], t.s[1])).sort((a, b) => a - b);
    const r = Math.max(2000, vis[Math.min(4, vis.length - 1)] || 20000);
    map.fitBounds(L.latLng(S.me).toBounds(r * 2.2));
    $('near').textContent = 'Near me ✓';
    renderList();
  }, err => {
    $('near').textContent = 'Near me';
    alertLine(err.code === 1 ? 'Location is turned off for this site. You can still search or move the map.' : 'Could not find your location. Try again, or search instead.');
  }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
}
function alertLine(t) { $('dataline').textContent = t; setTimeout(showDataLine, 6000); }

/* ---------- reporting ---------- */
function openReport(t, latlng, general) {
  reportFor = general ? { type: 'App feedback', id: null, name: 'App feedback', lat: null, lon: null }
    : t ? { type: 'Track problem', id: t.id, name: t.name, lat: t.s[0], lon: t.s[1], tier: tierWord(t), doc: t.url || (t.flocs || []).join(', ') }
    : { type: 'Missing track', id: null, name: 'Missing track', lat: latlng.lat, lon: latlng.lng };
  $('repTitle').textContent = general ? 'Feedback about this app' : t ? 'Report a problem' : 'Report a missing track';
  $('repSpot').textContent = general ? 'Tell us what would make this app better for you. For a problem with a particular track, open that track and use "Report a problem" instead.'
    : t ? `${t.name} (${tierWord(t).toLowerCase()})` : `At ${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)}. Tell us the track's name and what it's like if you can.`;
  $('repText').placeholder = general ? 'Your feedback' : t ? 'For example: three steps at the bridge, or the gravel is loose after the first 200 m' : 'For example: the name, the surface, and whether there are steps';
  const opts = general ? FEEDBACK : t ? ISSUES : ['There is an accessible track here that is not on the map'];
  $('repIssues').innerHTML = opts.map((o, i) => `<label class="opt"><input type="radio" name="issue" value="${esc(o)}" ${i === 0 && !t ? 'checked' : ''} required> ${esc(o)}</label>`).join('');
  $('howWrap').hidden = !!general; $('repHow').value = '';
  $('repText').value = ''; $('repMsg').textContent = ''; $('repSend').disabled = false; $('repSend').textContent = 'Send report';
  $('rep').showModal();
}
async function sendReport(e) {
  e.preventDefault();
  const issue = $('repForm').querySelector('input[name=issue]:checked')?.value;
  if (!issue) { $('repMsg').textContent = 'Please choose what is wrong.'; return; }
  const r = { ...reportFor, _gotcha: $('repHp').value, issue, how: $('repHow').value || null, details: $('repText').value.trim(), contact: $('repContact').value.trim(), page: location.href, sent: new Date().toISOString() };
  const body = `Type: ${r.type}\nIssue: ${r.issue}\n` + (r.how ? `How they got on: ${r.how}\n` : '') + (r.lat != null ? `Track: ${r.name}${r.tier ? ' (' + r.tier + ')' : ''}\n${r.doc ? 'DOC: ' + r.doc + '\n' : ''}Location: ${r.lat.toFixed(6)}, ${r.lon.toFixed(6)}\n` : '') + `Details: ${r.details || '-'}\nContact: ${r.contact || '-'}\nPage: ${r.page}`;
  const subj = '[Tracks] ' + (r.type === 'App feedback' ? 'App feedback: ' + r.issue : r.type === 'Missing track' ? 'Missing track report' : 'Track report: ' + r.name);
  if (C.reportFormUrl) {
    $('repSend').disabled = true; $('repSend').textContent = 'Sending…';
    try {
      const res = await fetch(C.reportFormUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ ...C.reportFormExtra, subject: subj, _subject: subj, message: body, ...r, ...(r.contact ? { email: r.contact } : {}) }) });
      if (!res.ok) throw new Error(res.status);
      $('repMsg').textContent = 'Thanks, your report was sent. We check every report before passing it on.';
      $('repSend').textContent = 'Sent'; setTimeout(() => $('rep').close(), 2500);
    } catch (err) { $('repSend').disabled = false; $('repSend').textContent = 'Try again'; $('repMsg').textContent = 'Sorry, the report did not send. Check your connection and try again.'; }
  } else if (C.reportEmail) {
    location.href = `mailto:${C.reportEmail}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`;
    $('repMsg').textContent = `Your email app should open with the report filled in. If it doesn't, email ${C.reportEmail}.`;
  } else {
    try { await navigator.clipboard.writeText(body); } catch (err) {}
    $('repMsg').textContent = 'Reporting is not set up on this copy of the site yet. The report has been copied so you can paste it elsewhere.';
  }
}
function startTap() { tapping = true; $('tapmsg').style.display = 'block'; $('mapwrap').classList.add('tapping'); closeTrack(false); if (innerWidth <= 820) $('mapwrap').scrollIntoView({ block: 'start' }); $('tapCentre').focus({ preventScroll: true }); }
function stopTap() { tapping = false; $('tapmsg').style.display = 'none'; $('mapwrap').classList.remove('tapping'); }
function tapCentre() { stopTap(); $('addMissing').focus({ preventScroll: true }); openReport(null, map.getCenter()); }

/* ---------- data ---------- */
const fmtDate = t => new Date(t).toLocaleDateString('en-NZ', { timeZone: 'Pacific/Auckland', day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = t => new Date(t).toLocaleTimeString('en-NZ', { timeZone: 'Pacific/Auckland', hour: 'numeric', minute: '2-digit' });
function showDataLine() {
  if (info.failed) { $('dataline').innerHTML = 'Could not load the tracks. <button type="button" id="retry">Try again</button>'; $('retry').onclick = load; return; }
  if (!DATA.length) return;
  const wc = DATA.filter(t => t.tier === 'wc').length;
  const bits = [`${DATA.length} tracks (${wc} wheelchair accessible)`, `DOC data from ${fmtDate(info.built)}`,
    info.live ? `closures checked ${fmtTime(info.live)}` : info.liveFailed ? 'could not check for new closures' : 'checking for closures…'];
  $('dataline').textContent = bits.join(' · ');
}
// DOC's track records are read live so a closure shows up before the weekly rebuild
async function liveClosures() {
  try {
    const out = new Map();
    for (let off = 0; off < 5000; off += 1000) {
      const q = new URLSearchParams({ where: "SubObjectType IN ('Short Walk (disabled)','Short Walk')", outFields: '*', returnGeometry: false, f: 'json', resultOffset: off, resultRecordCount: 1000, orderByFields: 'OBJECTID' });
      const r = await fetch(C.closuresUrl + '?' + q); if (!r.ok) throw new Error(r.status);
      const j = await r.json(); if (j.error) throw new Error(j.error.message);
      for (const f of j.features) { const a = f.attributes; let st = null; for (let i = 1; i <= 20; i++) if (a['CharName' + i] === 'USER_STATUS') st = a['CharValue' + i]; out.set(a.FlocID, st); }
      if (!j.exceededTransferLimit) break;
    }
    for (const t of DATA) {
      if (!t.flocs?.length) continue;
      const st = t.flocs.map(f => out.get(f)).filter(Boolean); if (!st.length) continue;
      const closed = st.filter(s => /CLSD/.test(s)).length;
      t.status = closed === st.length ? 'closed' : closed ? 'part' : 'open';
    }
    info.live = Date.now();
    applyFilters();
    if (S.sel != null) openTrack(S.sel, 'hash');
  } catch (e) { console.warn('Closure check failed', e); info.liveFailed = true; }
  showDataLine();
}
function build(rows) {
  DATA = rows; byId = new Map(rows.map(t => [t.id, t]));
  markers.clear();
  for (const t of rows) {
    const m = L.marker(t.s, { icon: L.divIcon({ className: '', html: `<div class="pin ${t.tier}${isClosed(t) ? ' closed' : ''}">${t.tier === 'wc' ? WC_SVG : 'E'}</div>`, iconSize: [30, 30] }), title: `${t.name}, ${tierWord(t).toLowerCase()}, ${fmtLen(t.len)}`, riseOnHover: true });
    m.on('click', () => openTrack(t.id, 'marker'));
    m.on('keydown', e => { const k = e.originalEvent.key; if (k === 'Enter' || k === ' ') { e.originalEvent.preventDefault(); openTrack(t.id, 'marker'); } });
    m.on('add', () => m.getElement()?.firstChild?.classList.toggle('sel', S.sel === t.id));
    markers.set(t.id, m);
  }
  applyFilters(); showDataLine();
  const h = location.hash.match(/^#track-([\w-]+)$/);
  if (h && byId.has(h[1]) && S.sel == null) openTrack(h[1], 'hash');
}
async function load() {
  info = {}; $('dataline').textContent = 'Loading tracks…';
  try {
    const r = await fetch(C.dataUrl, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    info.built = j.built;
    build(j.tracks);
    liveClosures();
  } catch (e) { console.warn(e); info.failed = true; showDataLine(); }
}

/* ---------- setup ---------- */
function init() {
  const setH = () => document.documentElement.style.setProperty('--hh', document.querySelector('header').offsetHeight + 'px');
  setH();
  map = L.map('map', { zoomSnap: 0.5, minZoom: 5, maxZoom: C.tiles.maxZoom || 19 }).setView([-41.0, 173.0], 5.5);
  L.tileLayer(C.tiles.url, { attribution: C.tiles.attribution + ' · Tracks: DOC (CC BY 4.0)', maxZoom: C.tiles.maxZoom || 19 }).addTo(map);
  map.attributionControl.setPrefix(false);
  renderer = L.canvas({ padding: 0.3, tolerance: 8 });
  lineLayer = L.layerGroup().addTo(map);
  extras = L.layerGroup().addTo(map);
  cluster = L.markerClusterGroup({ disableClusteringAtZoom: 13, maxClusterRadius: 45, showCoverageOnHover: false, chunkedLoading: true,
    iconCreateFunction: cl => { const n = cl.getAllChildMarkers().length, sz = n < 10 ? 36 : n < 50 ? 42 : 50; return L.divIcon({ className: '', html: `<div class="cl" title="${n} tracks">${n}</div>`, iconSize: [sz, sz] }); } });
  map.addLayer(cluster);
  map.on('moveend', () => { drawLines(); renderList(); });
  map.on('click', e => { if (tapping) { stopTap(); openReport(null, e.latlng); } });
  $('q').addEventListener('input', debounce(e => { S.q = e.target.value.trim().toLowerCase(); applyFilters(true); }, 200));
  const tog = (id, k) => $(id).onclick = () => { S[k] = !S[k]; $(id).setAttribute('aria-pressed', S[k]); applyFilters(); };
  tog('fWc', 'wc'); tog('fEasy', 'easy'); tog('fToilet', 'toilet'); tog('fPark', 'park'); tog('fOpen', 'open');
  $('fLen').onchange = e => { S.len = +e.target.value; applyFilters(); };
  $('list').onclick = e => { const b = e.target.closest('button[data-id]'); if (b) openTrack(b.dataset.id, 'list'); };
  $('near').onclick = nearMe;
  $('addMissing').onclick = startTap;
  $('feedback').onclick = $('feedback2').onclick = () => openReport(null, null, true);
  $('tapCancel').onclick = () => { stopTap(); $('addMissing').focus(); }; $('tapCentre').onclick = tapCentre;
  $('repForm').addEventListener('submit', sendReport);
  $('repClose').onclick = () => $('rep').close();
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('rep').open) { if (tapping) { stopTap(); $('addMissing').focus(); } else if (S.sel != null) closeTrack(); } });
  addEventListener('hashchange', () => { const h = location.hash.match(/^#track-([\w-]+)$/); if (h) openTrack(h[1], 'hash'); });
  $('region').innerHTML = '<option value="">Go to a region…</option><option value="nz">All of New Zealand</option>' + C.regions.map((x, i) => `<option value="${i}">${esc(x[0])}</option>`).join('');
  $('region').onchange = e => { const v = e.target.value; if (!v) return; closeTrack(false); if (v === 'nz') map.setView([-41.0, 173.0], 5.5); else { const x = C.regions[+v]; map.setView([x[1], x[2]], x[3]); } e.target.value = ''; };
  new ResizeObserver(() => { setH(); map.invalidateSize(); }).observe(document.body);
  load();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
function debounce(f, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; }
init();
})();
