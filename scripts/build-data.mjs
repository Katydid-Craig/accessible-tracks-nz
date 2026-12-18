// Builds data/tracks.json: DOC's easy and wheelchair-accessible walks, with
// OpenStreetMap details (surface, steps, accessible toilets and parking nearby).
// Runs on GitHub Actions every week (see .github/workflows/refresh-data.yml).
// Needs Node 20 or later. No packages to install.
//
//   node scripts/build-data.mjs            full build
//   node scripts/build-data.mjs --no-osm   DOC data only (faster, for testing)
//   node scripts/build-data.mjs --bbox=-39.6,173.6,-38.9,174.6 --out=/tmp/t.json   one area only, for testing

import { writeFile, readFile } from 'node:fs/promises';

const ARC = 'https://services1.arcgis.com/3JjYDyG3oajxU6HO/ArcGIS/rest/services/';
// DOC's walks as shown on doc.govt.nz (names, descriptions, grades, links). Easiest = easy access / wheelchair.
const WEB = ARC + 'DOC_Walking_Experiences/FeatureServer/1/query';
// DOC's track asset records (current, weekly refresh): wheelchair category and open/closed status.
const ASSET = ARC + 'DOC_Tracks_Open_Data/FeatureServer/0/query';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const UA = 'accessible-tracks-nz data build (https://github.com/Katydid-Craig/accessible-tracks-nz)';
const NO_OSM = process.argv.includes('--no-osm');
const arg = k => (process.argv.find(a => a.startsWith('--' + k + '=')) || '').split('=')[1];
const BBOX = arg('bbox')?.split(',').map(Number) || null; // south,west,north,east
const OUT = arg('out') || new URL('../data/tracks.json', import.meta.url);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/* ---------- geometry (lat/lon in degrees, distances in metres) ---------- */
const R = 6371000, RAD = Math.PI / 180;
const hav = (a, b) => { const dLat = (b[0] - a[0]) * RAD, dLon = (b[1] - a[1]) * RAD, s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(s)); };
const lineLen = l => { let t = 0; for (let i = 1; i < l.length; i++) t += hav(l[i - 1], l[i]); return t; };
// Distance from point p to segment a-b, using a flat projection around p (fine at these scales)
function segDist(p, a, b) {
  const k = Math.cos(p[0] * RAD) * RAD * R, j = RAD * R;
  const ax = (a[1] - p[1]) * k, ay = (a[0] - p[0]) * j, bx = (b[1] - p[1]) * k, by = (b[0] - p[0]) * j;
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  let t = L2 ? -(ax * dx + ay * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(ax + t * dx, ay + t * dy);
}
function distToLines(p, lines) {
  let m = Infinity;
  for (const l of lines) { if (l.length === 1) m = Math.min(m, hav(p, l[0])); for (let i = 1; i < l.length; i++) m = Math.min(m, segDist(p, l[i - 1], l[i])); }
  return m;
}
const bboxOf = lines => { let b = [90, 180, -90, -180]; for (const l of lines) for (const [y, x] of l) b = [Math.min(b[0], y), Math.min(b[1], x), Math.max(b[2], y), Math.max(b[3], x)]; return b; };
const bboxNear = (a, b, m) => { const d = m / 111000, e = d / Math.cos(a[0] * RAD); return !(b[0] > a[2] + d || b[2] < a[0] - d || b[1] > a[3] + e || b[3] < a[1] - e); };
// Points spaced about every `step` metres along the lines, at most `max` of them
function sample(lines, step, max) {
  const total = lines.reduce((t, l) => t + lineLen(l), 0); step = Math.max(step, total / max);
  const out = [];
  for (const l of lines) { let acc = step; out.push(l[0]); for (let i = 1; i < l.length; i++) { const d = hav(l[i - 1], l[i]); acc += d; if (acc >= step) { out.push(l[i]); acc = 0; } } if (out.at(-1) !== l.at(-1)) out.push(l.at(-1)); }
  return out.slice(0, max);
}
const r5 = n => Math.round(n * 1e5) / 1e5;
const geomLines = g => !g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
const toLatLon = lines => lines.map(l => l.map(([x, y]) => [r5(y), r5(x)])).filter(l => l.length > 1);

/* ---------- DOC ---------- */
async function arcgis(url, where, outFields) {
  const out = [];
  for (let off = 0; off < 20000; off += 1000) {
    const q = new URLSearchParams({ where, outFields, outSR: '4326', f: 'geojson', ...(BBOX ? { geometry: [BBOX[1], BBOX[0], BBOX[3], BBOX[2]].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects' } : {}), resultOffset: off, resultRecordCount: 1000, orderByFields: 'OBJECTID', geometryPrecision: 5, maxAllowableOffset: 0.00003 });
    let j;
    for (let tries = 0; ; tries++) {
      try { const r = await fetch(url + '?' + q, { headers: { 'User-Agent': UA } }); if (!r.ok) throw new Error('HTTP ' + r.status); j = await r.json(); if (j.error) throw new Error(j.error.message); break; }
      catch (e) { if (tries >= 3) throw e; log('retry', url, e.message); await sleep(5000 * (tries + 1)); }
    }
    out.push(...(j.features || []));
    if (!(j.properties?.exceededTransferLimit || j.exceededTransferLimit) && (j.features || []).length < 1000) break;
  }
  return out;
}
// Asset names use DOC's internal abbreviations
const ABBR = { Crpk: 'Carpark', Cpk: 'Carpark', Br: 'Bridge', Vc: 'Visitor Centre', Wk: 'Walk', Trk: 'Track', Interp: 'Interpretation', Rd: 'Road', Lk: 'Lake', Mt: 'Mount', Sh: 'State Highway', Nth: 'North', Sth: 'South', Incl: 'including', Susp: 'Suspension', Fls: 'Falls', Vp: 'Viewpoint' };
function tidyName(s) {
  return String(s || 'Unnamed track').replace(/\s*\([A-Z][a-z]{1,4}\)\s*$/, '').replace(/\b[A-Z][a-z]{1,5}\b/g, w => ABBR[w] || w)
    .replace(/\b(To|And|Of|The|Via|At|In)\b/g, (w, _, i) => i ? w.toLowerCase() : w).replace(/\s+/g, ' ').trim();
}
const chars = p => { const o = {}; for (let i = 1; i <= 20; i++) if (p['CharName' + i]) o[p['CharName' + i]] = p['CharValue' + i]; return o; };

async function loadDoc() {
  log('DOC website walks…');
  const web = await arcgis(WEB, "difficulty LIKE 'Easiest%' OR difficulty LIKE 'Easy%'", 'OBJECTID,name,introduction,difficulty,completionTime,introductionThumbnail,walkingAndTrampingWebPage,dateLoadedToGIS');
  log(web.length, 'website walks. DOC track assets…');
  const assets = await arcgis(ASSET, "SubObjectType IN ('Short Walk (disabled)','Short Walk')", '*');
  log(assets.length, 'asset tracks');
  const A = assets.map(f => { const c = chars(f.properties), lines = toLatLon(geomLines(f.geometry)); return {
    floc: f.properties.FlocID, name: tidyName(f.properties.TechObjectName), wc: f.properties.SubObjectType === 'Short Walk (disabled)' || c.WEB_CATEGORY_TRACK === 'Easy access (wheelchair)',
    status: c.USER_STATUS, dur: c.WEB_WALKING_DURATION, dogs: c.WEB_DOGS_ALLOWED, type: c.WEB_TRACK_TYPE, lines, bbox: bboxOf(lines), used: false }; })
    .filter(a => a.lines.length && !/^(INIT|REMD)/.test(a.status || ''));

  const T = [];
  for (const f of web) {
    const p = f.properties, lines = toLatLon(geomLines(f.geometry)); if (!lines.length) continue;
    const id = (/link\/([0-9a-f]{32})/i.exec(p.walkingAndTrampingWebPage || '') || [])[1] || 'w' + p.OBJECTID;
    const t = { id, name: p.name.trim(), src: 'web', grade: /^Easiest/.test(p.difficulty) ? 'Easiest' : 'Easy', intro: p.introduction || null,
      thumb: /no-photo/.test(p.introductionThumbnail || '') ? null : p.introductionThumbnail || null, url: p.walkingAndTrampingWebPage || null, time: p.completionTime || null,
      lines, bbox: bboxOf(lines), assets: [] };
    T.push(t);
  }
  // Match each DOC asset track to the website walk it is part of: most of its points lie within 40 m of the walk.
  for (const a of A) {
    const pts = sample(a.lines, 25, 40);
    let best = null, bestShare = 0;
    for (const t of T) {
      if (!bboxNear(t.bbox, a.bbox, 60)) continue;
      const share = pts.filter(p => distToLines(p, t.lines) < 40).length / pts.length;
      if (share > bestShare) { best = t; bestShare = share; }
    }
    if (best && bestShare >= 0.5) { best.assets.push(a); a.used = true; }
  }
  // Asset tracks that match no website walk become entries of their own
  for (const a of A.filter(a => !a.used)) T.push({ id: 'a-' + a.floc, name: a.name, src: 'asset', grade: a.wc ? 'Easiest' : 'Easy', intro: null, thumb: null, url: null, time: a.dur || null, lines: a.lines, bbox: a.bbox, assets: [a] });

  for (const t of T) {
    const as = t.assets;
    t.wcAsset = as.some(a => a.wc);
    t.tier = t.grade === 'Easiest' || t.wcAsset ? 'wc' : 'easy';
    t.flocs = as.map(a => a.floc);
    const closed = as.filter(a => /CLSD/.test(a.status || '')).length;
    t.status = !as.length ? null : closed === as.length ? 'closed' : closed ? 'part' : 'open';
    t.type = as.map(a => a.type).find(Boolean) || null;
    t.dogs = as.map(a => a.dogs).find(Boolean) || null;
    t.len = Math.round(t.lines.reduce((s, l) => s + lineLen(l), 0));
    delete t.assets;
  }
  log(T.length, 'tracks,', T.filter(t => t.tier === 'wc').length, 'wheelchair tier,', A.filter(a => a.used).length, 'of', A.length, 'asset tracks matched');
  return T;
}

/* ---------- OpenStreetMap ---------- */
async function overpass(query) {
  for (let round = 0; round < 3; round++) {
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA }, body: 'data=' + encodeURIComponent(query) });
        const txt = await r.text();
        if (!r.ok || txt[0] !== '{') throw new Error('HTTP ' + r.status + ' ' + txt.slice(0, 80).replace(/\s+/g, ' '));
        const j = JSON.parse(txt);
        if (j.remark && /runtime error|timed out/i.test(j.remark)) throw new Error(j.remark.slice(0, 120));
        return j.elements || [];
      } catch (e) { log('overpass', url.split('/')[2], e.message); await sleep(4000); }
    }
    await sleep(20000 * (round + 1));
  }
  throw new Error('All Overpass servers failed');
}
const ptOf = e => e.lat != null ? [e.lat, e.lon] : e.center ? [e.center.lat, e.center.lon] : null;

async function loadNationwide() {
  log('OSM nationwide: toilets and mobility parking…');
  const A = BBOX ? `(${BBOX.map((x, i) => x + (i < 2 ? -0.05 : 0.05)).join(',')})` : '(area.nz)';
  const q = `[out:json][timeout:300];area["ISO3166-1"="NZ"][admin_level=2]->.nz;
(nwr${A}[amenity=toilets];nwr${A}["toilets:wheelchair"~"^(yes|designated|limited)$"];
 nwr${A}[amenity=parking_space][parking_space=disabled];nwr${A}[amenity=parking]["capacity:disabled"];);out center tags;`;
  const els = await overpass(q);
  const toilets = [], mob = [];
  for (const e of els) {
    const p = ptOf(e), t = e.tags || {}; if (!p) continue;
    if (t.amenity === 'toilets') toilets.push({ p, wc: t.wheelchair || null, name: t.name || null, access: t.access || null, osm: e.type[0] + e.id });
    else if (t['toilets:wheelchair']) toilets.push({ p, wc: t['toilets:wheelchair'] === 'designated' ? 'yes' : t['toilets:wheelchair'], name: t.name || null, access: t.access || null, osm: e.type[0] + e.id, inside: true });
    else if (t.amenity === 'parking_space') mob.push({ p, n: +t.capacity || 1, osm: e.type[0] + e.id });
    else { const c = t['capacity:disabled']; if (c && c !== 'no' && c !== '0') mob.push({ p, n: /^\d+$/.test(c) ? +c : null, osm: e.type[0] + e.id, lot: t.name || true }); }
  }
  log(toilets.length, 'toilets,', mob.length, 'mobility parking records');
  return { toilets, mob };
}
function nearest(lines, items, maxD, pick = () => true) {
  let best = null;
  for (const it of items) { if (!pick(it)) continue; const d = distToLines(it.p, lines); if (d <= maxD && (!best || d < best.d)) best = { ...it, d: Math.round(d) }; }
  return best;
}
const SURF = { asphalt: 'Sealed', concrete: 'Concrete', 'concrete:plates': 'Concrete', paved: 'Sealed', paving_stones: 'Paving', sett: 'Paving', wood: 'Boardwalk', metal: 'Metal grating',
  compacted: 'Compacted gravel', fine_gravel: 'Fine gravel', gravel: 'Gravel', pebblestone: 'Loose stones', rock: 'Rock', unpaved: 'Unsealed', ground: 'Earth', dirt: 'Earth', earth: 'Earth',
  grass: 'Grass', sand: 'Sand', mud: 'Mud', woodchips: 'Woodchips', grass_paver: 'Grass paver' };
const PATHS = '^(footway|path|track|pedestrian|cycleway|steps|bridleway|living_street|service)$';
// Surface, steps and wheelchair tags of the OSM paths that run along each track
async function pathDetails(T) {
  const BATCH = 12;
  for (let i = 0; i < T.length; i += BATCH) {
    const group = T.slice(i, i + BATCH);
    const parts = group.map(t => { const pts = sample(t.lines, 30, 60); return `way(around:12,${pts.map(p => p.join(',')).join(',')})[highway~"${PATHS}"];`; }).join('\n');
    let ways;
    try { ways = await overpass(`[out:json][timeout:180];(${parts});out tags geom;`); }
    catch (e) { log('batch', i, 'failed:', e.message); continue; }
    for (const t of group) {
      t._pathsDone = true;
      const o = { mapped: 0, surf: {}, wcYes: 0, wcLimited: 0, wcNo: 0, steps: 0, incl: null, width: null, smooth: {} };
      for (const w of ways) {
        if (!w.geometry || !bboxNear(t.bbox, bboxOf([w.geometry.map(g => [g.lat, g.lon])]), 30)) continue;
        const g = w.geometry.map(x => [x.lat, x.lon]), tg = w.tags || {};
        let len = 0;
        for (let k = 1; k < g.length; k++) { const mid = [(g[k - 1][0] + g[k][0]) / 2, (g[k - 1][1] + g[k][1]) / 2]; if (distToLines(mid, t.lines) < 15) len += hav(g[k - 1], g[k]); }
        if (len < 5) continue;
        o.mapped += len;
        if (tg.highway === 'steps') o.steps += len;
        const s = SURF[tg.surface] || (tg.surface ? 'Other' : 'Not recorded'); o.surf[s] = (o.surf[s] || 0) + len;
        if (tg.wheelchair === 'yes' || tg.wheelchair === 'designated') o.wcYes += len; else if (tg.wheelchair === 'limited') o.wcLimited += len; else if (tg.wheelchair === 'no') o.wcNo += len;
        if (tg.smoothness) o.smooth[tg.smoothness] = (o.smooth[tg.smoothness] || 0) + len;
        const inc = /^(-?\d+(\.\d+)?)%$/.exec(tg.incline || ''); if (inc) o.incl = Math.max(o.incl ?? 0, Math.abs(+inc[1]));
        const wd = parseFloat(tg.width); if (wd > 0 && wd < 20) o.width = Math.min(o.width ?? 99, wd);
      }
      if (!o.mapped) continue;
      const rnd = x => { for (const k in x) x[k] = Math.round(x[k]); return x; };
      t.osm = { mapped: Math.round(o.mapped), surf: rnd(o.surf), wcYes: Math.round(o.wcYes), wcLimited: Math.round(o.wcLimited), wcNo: Math.round(o.wcNo), steps: Math.round(o.steps), incl: o.incl, width: o.width, smooth: rnd(o.smooth) };
    }
    log('paths', Math.min(i + BATCH, T.length), '/', T.length);
    if ((i / BATCH) % 10 === 9) await save(true);
    await sleep(2000);
  }
}

// Writes data/tracks.json. Called after each stage, so a slow OpenStreetMap run still leaves usable data.
let prevOsm = null;
async function save(osmDone, last) {
  if (prevOsm === null) { try { prevOsm = JSON.parse(await readFile(OUT, 'utf8')); } catch (e) { prevOsm = false; } }
  const old = prevOsm ? new Map(prevOsm.tracks.map(t => [t.id, t])) : new Map();
  const rows = T.map(t => {
    const r = { ...t };
    // OSM details missing this run (OSM failed or not reached yet): keep last week's
    const o = old.get(t.id); if (o) for (const k of ['osm', 'toilet', 'accToilet', 'mobPark']) if (!r[k] && o[k] && !(osmDone && k !== 'osm') && !(t._pathsDone && k === 'osm')) r[k] = o[k];
    // Map pin and directions: the track point nearest to mobility parking or a toilet, otherwise the track's first point
    const near = r.mobPark?.ll || r.toilet?.ll;
    let s = t.lines[0][0];
    if (near) { let bd = Infinity; for (const l of t.lines) for (const p of l) { const d = hav(p, near); if (d < bd) { bd = d; s = p; } } }
    r.s = s; delete r.bbox; delete r._pathsDone;
    return r;
  }).sort((a, b) => a.name.localeCompare(b.name));
  // Each change to this file costs a Netlify deploy, so leave it alone if no track has changed
  if (prevOsm && JSON.stringify(prevOsm.tracks) === JSON.stringify(rows)) { if (last) log('no track changes, file left as it was'); return; }
  const out = { built: new Date().toISOString(), osm: osmDone ? new Date().toISOString() : prevOsm?.osm, tracks: rows };
  await writeFile(OUT, JSON.stringify(out));
  if (last) log('wrote', rows.length, 'tracks,', Math.round(JSON.stringify(out).length / 1024), 'KB');
}

/* ---------- main ---------- */
const T = await loadDoc();
let osmOk = false;
if (!NO_OSM) {
  try {
    const { toilets, mob } = await loadNationwide();
    for (const t of T) {
      const tl = nearest(t.lines, toilets, 500), acc = nearest(t.lines, toilets, 1000, x => x.wc === 'yes');
      if (tl) t.toilet = { d: tl.d, wc: tl.wc, name: tl.name, ll: tl.p.map(r5), inside: tl.inside || undefined };
      if (acc && (!tl || acc.osm !== tl.osm)) t.accToilet = { d: acc.d, name: acc.name, ll: acc.p.map(r5), inside: acc.inside || undefined };
      else if (acc) t.accToilet = t.toilet;
      const mp = nearest(t.lines, mob, 500); if (mp) t.mobPark = { d: mp.d, n: mp.n, ll: mp.p.map(r5) };
    }
    await save(true);
    await pathDetails(T);
    osmOk = true;
  } catch (e) { log('OSM step failed, keeping DOC data only:', e.message); }
}
await save(osmOk, true);
