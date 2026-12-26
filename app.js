'use strict';

// BoothCaliper UI controller — 100% local, zero upload.
const el = id => document.getElementById(id);
const STORAGE_LANG = 'booth-caliper.language';
const STORAGE_DRAFT = 'booth-caliper.draft';
const SCHEMA_VERSION = 1;

const CARD_PRESETS = {
  '90x54': [90, 54],
  '85.6x53.98': [85.6, 53.98],
  '88.9x50.8': [88.9, 50.8]
};

const language = el('language');
const dialog = document.querySelector('dialog');
const mainCanvas = el('mainCanvas');
const mainCtx = mainCanvas.getContext('2d');
const cardCropCanvas = el('cardCropCanvas');
const specPreviewCanvas = el('specPreviewCanvas');

const state = {
  stage: 'capture', // capture | measure | export
  preset: '90x54',
  flipped: false,
  mode: 'corners', // corners | measure
  viewFlat: false,
  imgCanvas: null,
  imgW: 0,
  imgH: 0,
  corners: [], // 4 points in source image pixel coords [TL, TR, BR, BL]
  cal: null,
  flatCache: null, // { canvas, bounds, key }
  cardCropCache: null, // { canvas, key }
  measurements: [], // [{ id, label, p1:{x,y}, p2:{x,y} }] in source image pixel coords
  pendingPt: null, // first tap point in source image pixel coords
  drag: null, // { type:'corner'|'end'|'place', index?, end?, vx, vy, sp? }
  isDemo: false,
  contact: {
    sampleName: '',
    company: '',
    name: '',
    title: '',
    phone: '',
    email: '',
    qty: '',
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    notes: ''
  },
  undoSnapshot: null,
  cameraStream: null,
  hasWork: false
};

// Expose safe update guard for site.js (checked before installed-mode reload).
function isBoothBusy() {
  return Boolean(state.imgCanvas && (state.measurements.length > 0 || state.contact.sampleName || state.contact.company));
}

// --- Safe storage helpers (isolated literal methods for history archival) ---
function readStorage(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeStorage(key, val) {
  try { localStorage.setItem(key, val); } catch {}
}
function deleteStorage(key) {
  try { localStorage.removeItem(key); } catch {}
}

// Global defensive error boundary.
function showErrorBanner(msg) {
  const banner = el('errorBanner');
  if (!banner) return;
  el('errorMsg').textContent = msg || t('errBanner');
  banner.hidden = false;
}
window.addEventListener('error', () => showErrorBanner());
window.addEventListener('unhandledrejection', () => showErrorBanner());
el('errorReset').onclick = () => {
  deleteStorage(STORAGE_DRAFT);
  el('errorBanner').hidden = true;
  resetAllState(false);
  setStage('capture');
};

// --- Language ---
let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
if (!choice) choice = matchLanguage(readStorage(STORAGE_LANG));
el('version').textContent = RELEASE;
language.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}
function t(key) {
  const code = currentLang();
  return messages[code]?.[key] ?? messages.en[key] ?? key;
}

function translate() {
  const code = currentLang();
  const dict = messages[code];
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = dict.appTitle || 'BoothCaliper';
  language.options[0].textContent = dict.auto;
  language.value = choice || 'auto';
  for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', dict[id]);
  for (const node of document.querySelectorAll('[data-text]')) {
    if (dict[node.dataset.text] !== undefined) node.textContent = dict[node.dataset.text];
  }
  for (const node of document.querySelectorAll('[data-html]')) {
    const raw = dict[node.dataset.html] || '';
    // Render only trusted static locale markup containing <strong> tags.
    node.replaceChildren();
    const parts = raw.split(/(<strong>.*?<\/strong>)/g);
    for (const part of parts) {
      if (part.startsWith('<strong>') && part.endsWith('</strong>')) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(8, -9);
        node.append(strong);
      } else if (part) {
        node.append(document.createTextNode(part));
      }
    }
  }
  el('cardPresetMeasure').setAttribute('aria-label', t('cardSizeLabel'));
  updateCalUI();
  renderMeasureList();
  updateViewToggleLabels();
  if (state.stage === 'export' && state.imgCanvas) renderExportPreview();
}

language.onchange = () => {
  choice = matchLanguage(language.value);
  if (choice) writeStorage(STORAGE_LANG, choice);
  else deleteStorage(STORAGE_LANG);
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};
window.addEventListener('languagechange', () => { if (!choice) translate(); });

// --- Toast (Top Layer popover) ---
let toastTimer = null;
function showToast(text) {
  const node = el('toast');
  node.textContent = text;
  node.hidden = false;
  try {
    if (typeof node.showPopover === 'function' && !node.matches(':popover-open')) node.showPopover();
  } catch {}
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    try {
      if (typeof node.hidePopover === 'function' && node.matches(':popover-open')) node.hidePopover();
    } catch {}
    node.hidden = true;
  }, 2100);
}

// --- Draft persistence (contact + card standard only; images stay in RAM for privacy/quota) ---
function saveDraft() {
  const payload = {
    schemaVersion: SCHEMA_VERSION,
    preset: state.preset,
    flipped: state.flipped,
    contact: state.contact
  };
  writeStorage(STORAGE_DRAFT, JSON.stringify(payload));
}
function loadDraft() {
  const raw = readStorage(STORAGE_DRAFT);
  if (!raw) return;
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') return;
    if (d.preset && Object.hasOwn(CARD_PRESETS, d.preset)) state.preset = d.preset;
    if (typeof d.flipped === 'boolean') state.flipped = d.flipped;
    if (d.contact && typeof d.contact === 'object') {
      for (const k of Object.keys(state.contact)) {
        if (typeof d.contact[k] === 'string') state.contact[k] = d.contact[k].slice(0, 240);
      }
    }
  } catch {
    deleteStorage(STORAGE_DRAFT);
  }
}

function getCardDims() {
  const [w, h] = CARD_PRESETS[state.preset] || [90, 54];
  return state.flipped ? { w: h, h: w } : { w, h };
}
function getCardLabel() {
  const { w, h } = getCardDims();
  return `${w}×${h} mm`;
}

// --- Stage navigation ---
function setStage(next) {
  if ((next === 'measure' || next === 'export') && !state.imgCanvas) return;
  if (next !== 'capture') stopCamera();
  state.stage = next;
  el('stageCapture').hidden = next !== 'capture';
  el('stageMeasure').hidden = next !== 'measure';
  el('stageExport').hidden = next !== 'export';
  el('tabCapture').classList.toggle('active', next === 'capture');
  el('tabMeasure').classList.toggle('active', next === 'measure');
  el('tabExport').classList.toggle('active', next === 'export');
  el('tabMeasure').disabled = !state.imgCanvas;
  el('tabExport').disabled = !state.imgCanvas;
  if (next === 'measure') {
    recomputeCalibration();
    renderCanvas();
  } else if (next === 'export') {
    if (state.cal?.ok && !state.cal.minAreaOk) showToast(t('toastLowAcc'));
    syncFormFromState();
    renderExportPreview();
  }
}
el('tabCapture').onclick = () => setStage('capture');
el('tabMeasure').onclick = () => setStage('measure');
el('tabExport').onclick = () => setStage('export');
el('btnToExport').onclick = () => setStage('export');
el('btnBackMeasure').onclick = () => setStage('measure');
el('btnRetake').onclick = () => setStage('capture');

// --- Help dialog & keyboard shortcuts ---
el('help').onclick = () => dialog.showModal();
document.addEventListener('keydown', event => {
  if (event.defaultPrevented) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'z') {
    if (state.stage === 'measure' && !el('btnUndoMeasure').disabled) {
      event.preventDefault();
      el('btnUndoMeasure').click();
    }
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === '?' && !dialog.open) {
    event.preventDefault();
    dialog.showModal();
  }
});

// --- Card preset sync ---
function applyPresetChange(val) {
  if (!Object.hasOwn(CARD_PRESETS, val)) return;
  state.preset = val;
  el('cardPresetMeasure').value = val;
  state.flatCache = null;
  state.cardCropCache = null;
  if (!state.isDemo) saveDraft();
  if (state.imgCanvas) {
    recomputeCalibration();
    renderCanvas();
    if (state.stage === 'export') renderExportPreview();
  }
}
function flipCard() {
  state.flipped = !state.flipped;
  state.flatCache = null;
  state.cardCropCache = null;
  if (!state.isDemo) saveDraft();
  if (state.imgCanvas) {
    recomputeCalibration();
    renderCanvas();
    if (state.stage === 'export') renderExportPreview();
  }
  showToast(getCardLabel());
}
el('cardPresetMeasure').onchange = e => applyPresetChange(e.target.value);
el('btnFlipCard').onclick = flipCard;

// --- Camera / Upload / Demo ---
function stopCamera() {
  if (state.cameraStream) {
    for (const track of state.cameraStream.getTracks()) track.stop();
    state.cameraStream = null;
  }
  el('camVideo').srcObject = null;
  el('camPreviewWrap').hidden = true;
}

el('btnOpenCam').onclick = async () => {
  el('camError').hidden = true;
  if (!navigator.mediaDevices?.getUserMedia) {
    el('camError').textContent = t('camUnavailable');
    el('camError').hidden = false;
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false
    });
    state.cameraStream = stream;
    const video = el('camVideo');
    video.srcObject = stream;
    el('camPreviewWrap').hidden = false;
  } catch {
    el('camError').textContent = t('camUnavailable');
    el('camError').hidden = false;
  }
};
el('btnStopCam').onclick = stopCamera;
el('btnSnap').onclick = () => {
  const video = el('camVideo');
  if (!video.videoWidth || !video.videoHeight) return;
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(video.videoWidth * scale);
  c.height = Math.round(video.videoHeight * scale);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  stopCamera();
  loadImageCanvas(c, defaultCorners(c.width, c.height), []);
};

function defaultCorners(w, h) {
  // Default rectangle occupying ~18% of frame on the left half.
  const cw = w * 0.44;
  const { w: mw, h: mh } = getCardDims();
  const ch = Math.min(h * 0.62, cw * (mh / mw));
  const x0 = w * 0.1;
  const y0 = (h - ch) / 2;
  return [
    { x: x0, y: y0 },
    { x: x0 + cw, y: y0 },
    { x: x0 + cw, y: y0 + ch },
    { x: x0, y: y0 + ch }
  ];
}

function loadImageCanvas(canvas, corners, measurements, contactOverride, options = {}) {
  const wasDemo = state.isDemo;
  state.isDemo = Boolean(options.isDemo);
  if (wasDemo && !state.isDemo) {
    // Restore user's persisted draft when leaving demo mode for a real photo
    state.contact = {
      sampleName: '', company: '', name: '', title: '', phone: '', email: '', qty: '',
      dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      notes: ''
    };
    loadDraft();
    el('cardPresetMeasure').value = state.preset;
  }
  state.imgCanvas = canvas;
  state.imgW = canvas.width;
  state.imgH = canvas.height;
  state.corners = corners.map(p => ({ x: p.x, y: p.y }));
  state.measurements = measurements.map(m => ({ id: m.id, label: m.label || '', p1: { ...m.p1 }, p2: { ...m.p2 } }));
  state.pendingPt = null;
  state.flatCache = null;
  state.cardCropCache = null;
  state.viewFlat = false;
  state.hasWork = true;
  if (contactOverride) {
    state.contact = { ...state.contact, ...contactOverride };
    if (!state.isDemo) saveDraft();
  }
  state.mode = measurements.length ? 'measure' : 'corners';
  syncModeUI();
  setStage('measure');
}

el('filePhoto').onchange = e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => showToast(t('errFileLoad'));
  reader.onload = () => {
    const img = new Image();
    img.onerror = () => showToast(t('errFileLoad'));
    img.onload = () => {
      const maxSide = 1600;
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      loadImageCanvas(c, defaultCorners(c.width, c.height), []);
    };
    img.src = String(reader.result);
  };
  reader.readAsDataURL(file);
};

el('btnLoadDemo').onclick = () => {
  state.preset = '90x54';
  state.flipped = false;
  el('cardPresetMeasure').value = '90x54';
  const scene = BoothDemo.createDemoScene();
  loadImageCanvas(scene.canvas, scene.corners, scene.measurements, scene.contact, { isDemo: true });
  showToast(t('toastDemo'));
};

// --- Calibration & Homography ---
function recomputeCalibration() {
  if (!state.imgCanvas) { state.cal = null; return; }
  const { w, h } = getCardDims();
  state.cal = BoothHomography.calibrate(state.corners, state.imgW, state.imgH, w, h);
  state.flatCache = null;
  state.cardCropCache = null;
  updateCalUI();
  renderMeasureList();
}

function updateCalUI() {
  const badge = el('calBadge');
  const hint = el('calHint');
  if (!state.imgCanvas) { badge.textContent = ''; hint.textContent = ''; return; }
  if (!state.cal?.ok) {
    badge.textContent = t('calInvalid');
    badge.className = 'cal-badge warn';
    hint.textContent = t('calInvalid');
    return;
  }
  const pct = (state.cal.areaRatio * 100).toFixed(1);
  if (!state.cal.minAreaOk) {
    badge.textContent = t('calWarnSmall').replace('{pct}', pct);
    badge.className = 'cal-badge warn';
  } else if (state.cal.highSkew) {
    badge.textContent = t('calWarnSkew').replace('{pct}', pct);
    badge.className = 'cal-badge warn';
  } else {
    badge.textContent = t('calOk').replace('{pct}', pct);
    badge.className = 'cal-badge';
  }
  hint.textContent = state.viewFlat
    ? t('hintFlatNote')
    : state.mode === 'corners' ? t('hintCorners') : t('hintMeasure');
}

function syncModeUI() {
  el('modeCorners').classList.toggle('active', state.mode === 'corners');
  el('modeMeasure').classList.toggle('active', state.mode === 'measure');
  el('btnUndoMeasure').disabled =
    state.measurements.length === 0 &&
    !state.pendingPt &&
    !state.undoSnapshot?.measurements &&
    !state.undoSnapshot?.corners;
  el('btnClearMeasures').disabled = state.measurements.length === 0 && !state.pendingPt;
  updateCalUI();
}
function updateViewToggleLabels() {
  const label = state.viewFlat ? t('viewPhoto') : t('viewFlat');
  el('toggleView').textContent = label;
  el('toggleView').classList.toggle('active', state.viewFlat);
  el('specViewToggle').textContent = label;
  el('specViewToggle').classList.toggle('active', state.viewFlat);
}

el('modeCorners').onclick = () => {
  state.mode = 'corners';
  state.pendingPt = null;
  if (state.viewFlat) { state.viewFlat = false; updateViewToggleLabels(); }
  syncModeUI();
  renderCanvas();
};
el('modeMeasure').onclick = () => {
  state.mode = 'measure';
  syncModeUI();
  renderCanvas();
};
function toggleFlatView() {
  if (!state.cal?.ok) { showToast(t('calInvalid')); return; }
  state.viewFlat = !state.viewFlat;
  if (state.viewFlat && state.mode === 'corners') state.mode = 'measure';
  syncModeUI();
  updateViewToggleLabels();
  renderCanvas();
  if (state.stage === 'export') renderExportPreview();
}
el('toggleView').onclick = toggleFlatView;
el('specViewToggle').onclick = toggleFlatView;

el('btnResetCorners').onclick = () => {
  if (!state.imgCanvas) return;
  state.undoSnapshot = {
    ...(state.undoSnapshot || {}),
    corners: state.corners.map(p => ({ x: p.x, y: p.y }))
  };
  state.corners = defaultCorners(state.imgW, state.imgH);
  state.viewFlat = false;
  state.mode = 'corners';
  syncModeUI();
  updateViewToggleLabels();
  recomputeCalibration();
  renderCanvas();
  showToast(t('toastCornersReset'));
};
el('btnUndoMeasure').onclick = () => {
  if (state.pendingPt) {
    state.pendingPt = null;
  } else if (state.undoSnapshot?.corners && state.mode === 'corners') {
    state.corners = state.undoSnapshot.corners;
    delete state.undoSnapshot.corners;
    if (!state.undoSnapshot.measurements && !state.undoSnapshot.contact) state.undoSnapshot = null;
    recomputeCalibration();
    showToast(t('toastRestored'));
  } else if (state.measurements.length) {
    state.measurements.pop();
  } else if (state.undoSnapshot?.measurements) {
    state.measurements = state.undoSnapshot.measurements;
    delete state.undoSnapshot.measurements;
    if (!state.undoSnapshot.corners && !state.undoSnapshot.contact) {
      state.undoSnapshot = null;
      el('btnUndoReset').hidden = true;
    }
    showToast(t('toastRestored'));
  } else if (state.undoSnapshot?.corners) {
    state.corners = state.undoSnapshot.corners;
    delete state.undoSnapshot.corners;
    if (!state.undoSnapshot.measurements && !state.undoSnapshot.contact) state.undoSnapshot = null;
    recomputeCalibration();
    showToast(t('toastRestored'));
  }
  syncModeUI();
  renderMeasureList();
  renderCanvas();
};
el('btnClearMeasures').onclick = () => {
  if (!state.measurements.length && !state.pendingPt) return;
  state.undoSnapshot = { measurements: state.measurements.map(m => ({ ...m, p1: { ...m.p1 }, p2: { ...m.p2 } })) };
  state.measurements = [];
  state.pendingPt = null;
  syncModeUI();
  renderMeasureList();
  renderCanvas();
  showToast(t('toastCleared'));
};

// --- Rectified Flat Cache ---
function ensureFlatCache() {
  if (!state.cal?.ok || !state.imgCanvas) return null;
  const key = state.corners.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('|') + '|' + getCardLabel();
  if (state.flatCache?.key === key) return state.flatCache;
  const extraMm = [];
  for (const m of state.measurements) {
    extraMm.push(BoothHomography.applyHomography(state.cal.imgToMm, m.p1));
    extraMm.push(BoothHomography.applyHomography(state.cal.imgToMm, m.p2));
  }
  const bounds = BoothHomography.computePlaneBounds(state.cal, state.imgW, state.imgH, extraMm, 920);
  const srcCtx = state.imgCanvas.getContext('2d');
  const srcData = srcCtx.getImageData(0, 0, state.imgW, state.imgH).data;
  const outPixels = BoothHomography.warpToPlane(
    srcData, state.imgW, state.imgH, state.cal.mmToImg,
    bounds.minX, bounds.minY, bounds.pxPerMm, bounds.outW, bounds.outH
  );
  const c = document.createElement('canvas');
  c.width = bounds.outW;
  c.height = bounds.outH;
  c.getContext('2d').putImageData(new ImageData(outPixels, bounds.outW, bounds.outH), 0, 0);
  state.flatCache = { key, canvas: c, bounds };
  return state.flatCache;
}

function buildCardCropCanvas() {
  if (!state.cal?.ok || !state.imgCanvas) return null;
  const key = state.corners.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('|') + '|' + getCardLabel();
  if (state.cardCropCache?.key === key) return state.cardCropCache.canvas;
  const { w, h } = getCardDims();
  const pxPerMm = 5;
  const outW = Math.round(w * pxPerMm);
  const outH = Math.round(h * pxPerMm);
  const srcData = state.imgCanvas.getContext('2d').getImageData(0, 0, state.imgW, state.imgH).data;
  const outPixels = BoothHomography.warpToPlane(srcData, state.imgW, state.imgH, state.cal.mmToImg, 0, 0, pxPerMm, outW, outH);
  const c = document.createElement('canvas');
  c.width = outW;
  c.height = outH;
  c.getContext('2d').putImageData(new ImageData(outPixels, outW, outH), 0, 0);
  state.cardCropCache = { key, canvas: c };
  return c;
}

// Coordinate conversions between source image pixels <-> displayed canvas coords.
function srcToView(pt) {
  if (!state.viewFlat) return { x: pt.x, y: pt.y };
  const flat = ensureFlatCache();
  if (!flat) return { x: pt.x, y: pt.y };
  const mm = BoothHomography.applyHomography(state.cal.imgToMm, pt);
  if (!mm) return { x: 0, y: 0 };
  return {
    x: (mm.x - flat.bounds.minX) * flat.bounds.pxPerMm,
    y: (mm.y - flat.bounds.minY) * flat.bounds.pxPerMm
  };
}
function viewToSrc(pt) {
  if (!state.viewFlat) return { x: pt.x, y: pt.y };
  const flat = ensureFlatCache();
  if (!flat) return { x: pt.x, y: pt.y };
  const mm = {
    x: flat.bounds.minX + pt.x / flat.bounds.pxPerMm,
    y: flat.bounds.minY + pt.y / flat.bounds.pxPerMm
  };
  return BoothHomography.applyHomography(state.cal.mmToImg, mm) || { x: 0, y: 0 };
}

function activeBacking() {
  if (state.viewFlat) {
    const flat = ensureFlatCache();
    if (flat) return flat.canvas;
  }
  return state.imgCanvas;
}

function drawAnnotations(ctx, backingW, backingH, interactive) {
  const unit = Math.max(1, Math.min(backingW, backingH) / 760);
  const CORNER_LABELS = ['TL', 'TR', 'BR', 'BL'];

  // Card quad outline
  if (state.corners.length === 4) {
    const pts = state.corners.map(srcToView);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = state.cal?.minAreaOk ? 'rgba(47,93,80,0.09)' : 'rgba(180,76,30,0.12)';
    ctx.fill();
    ctx.strokeStyle = state.cal?.ok && state.cal.minAreaOk ? '#2f5d50' : '#b44c1e';
    ctx.lineWidth = (interactive ? 2.6 : 2.2) * unit;
    ctx.setLineDash([7 * unit, 5 * unit]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (interactive && !state.viewFlat) {
      pts.forEach((p, idx) => {
        const active = state.drag?.type === 'corner' && state.drag.index === idx;
        ctx.beginPath();
        ctx.arc(p.x, p.y, (active ? 18 : 13) * unit, 0, Math.PI * 2);
        ctx.fillStyle = active ? '#c88a2e' : (state.mode === 'corners' ? '#2f5d50' : 'rgba(47,93,80,0.75)');
        ctx.fill();
        ctx.lineWidth = 2.5 * unit;
        ctx.strokeStyle = '#fffef9';
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = `700 ${Math.round(10 * unit)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(CORNER_LABELS[idx], p.x, p.y);
      });
    }
    ctx.restore();
  }

  // Measurement lines
  state.measurements.forEach((m, i) => {
    const a = srcToView(m.p1);
    const b = srcToView(m.p2);
    const res = BoothHomography.measureMm(state.cal, m.p1, m.p2);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenPx = Math.hypot(dx, dy) || 1;
    const nx = -dy / lenPx;
    const ny = dx / lenPx;
    const tick = 9 * unit;

    ctx.save();
    // White halo for contrast on dark/light tables
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 5.4 * unit;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();

    ctx.strokeStyle = '#c88a2e';
    ctx.lineWidth = 2.6 * unit;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    // End perpendicular caliper ticks
    ctx.beginPath();
    ctx.moveTo(a.x - nx * tick, a.y - ny * tick); ctx.lineTo(a.x + nx * tick, a.y + ny * tick);
    ctx.moveTo(b.x - nx * tick, b.y - ny * tick); ctx.lineTo(b.x + nx * tick, b.y + ny * tick);
    ctx.stroke();

    // Endpoint knobs
    for (const p of [a, b]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, (interactive ? 7 : 5) * unit, 0, Math.PI * 2);
      ctx.fillStyle = '#fffef9';
      ctx.fill();
      ctx.strokeStyle = '#b44c1e';
      ctx.lineWidth = 2.2 * unit;
      ctx.stroke();
    }

    // Label pill at midpoint
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const labelStr = res ? `L${i + 1}: ${res.length.toFixed(1)} mm` : `L${i + 1}`;
    ctx.font = `700 ${Math.round(13.5 * unit)}px system-ui, sans-serif`;
    const tw = ctx.measureText(labelStr).width + 14 * unit;
    const th = 23 * unit;
    const ox = midX + nx * 18 * unit;
    const oy = midY + ny * 18 * unit;
    ctx.fillStyle = 'rgba(34, 48, 41, 0.92)';
    ctx.beginPath();
    ctx.roundRect(ox - tw / 2, oy - th / 2, tw, th, 6 * unit);
    ctx.fill();
    ctx.fillStyle = '#fffef9';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelStr, ox, oy);
    ctx.restore();
  });

  // Pending first tap point & live touch-down placement preview
  if (interactive && state.pendingPt) {
    const p = srcToView(state.pendingPt);
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 10 * unit, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(200,138,46,0.35)';
    ctx.fill();
    ctx.strokeStyle = '#b44c1e';
    ctx.lineWidth = 2.5 * unit;
    ctx.stroke();
    ctx.restore();
  }
  if (interactive && state.drag?.type === 'place' && state.drag.sp) {
    const cur = { x: state.drag.vx, y: state.drag.vy };
    ctx.save();
    if (state.pendingPt) {
      const a = srcToView(state.pendingPt);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 4.6 * unit;
      ctx.setLineDash([6 * unit, 4 * unit]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(cur.x, cur.y); ctx.stroke();
      ctx.strokeStyle = '#c88a2e';
      ctx.lineWidth = 2.4 * unit;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(cur.x, cur.y); ctx.stroke();
      ctx.setLineDash([]);
      const liveRes = BoothHomography.measureMm(state.cal, state.pendingPt, state.drag.sp);
      if (liveRes && liveRes.length > 0.1) {
        const txt = `${liveRes.length.toFixed(1)} mm`;
        ctx.font = `700 ${Math.round(13 * unit)}px system-ui, sans-serif`;
        const tw = ctx.measureText(txt).width + 14 * unit;
        const th = 22 * unit;
        const mx = (a.x + cur.x) / 2;
        const my = (a.y + cur.y) / 2 - 18 * unit;
        ctx.fillStyle = 'rgba(47, 93, 80, 0.94)';
        ctx.beginPath();
        ctx.roundRect(mx - tw / 2, my - th / 2, tw, th, 6 * unit);
        ctx.fill();
        ctx.fillStyle = '#fffef9';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, mx, my);
      }
    }
    ctx.beginPath();
    ctx.arc(cur.x, cur.y, 8 * unit, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(200,138,46,0.45)';
    ctx.fill();
    ctx.strokeStyle = '#b44c1e';
    ctx.lineWidth = 2.4 * unit;
    ctx.stroke();
    ctx.restore();
  }
}

function drawLoupe(ctx, backing, viewPt, backingW, backingH) {
  const unit = Math.max(1, Math.min(backingW, backingH) / 760);
  const radius = 58 * unit;
  const zoom = 3;
  const offsetY = viewPt.y < radius * 2.5 ? radius * 1.9 : -radius * 1.9;
  const cx = Math.max(radius + 8, Math.min(backingW - radius - 8, viewPt.x));
  const cy = Math.max(radius + 8, Math.min(backingH - radius - 8, viewPt.y + offsetY));
  const sampleHalf = radius / zoom;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.clip();
  ctx.drawImage(
    backing,
    viewPt.x - sampleHalf, viewPt.y - sampleHalf, sampleHalf * 2, sampleHalf * 2,
    cx - radius, cy - radius, radius * 2, radius * 2
  );
  // Crosshair inside loupe
  ctx.strokeStyle = '#c88a2e';
  ctx.lineWidth = 1.6 * unit;
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy); ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius); ctx.lineTo(cx, cy + radius);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = '#2f5d50';
  ctx.lineWidth = 3.5 * unit;
  ctx.stroke();
  ctx.restore();
}

function renderCanvas() {
  const backing = activeBacking();
  if (!backing) return;
  mainCanvas.width = backing.width;
  mainCanvas.height = backing.height;
  mainCtx.drawImage(backing, 0, 0);
  drawAnnotations(mainCtx, backing.width, backing.height, true);
  if (state.drag && Number.isFinite(state.drag.vx) && Number.isFinite(state.drag.vy)) {
    drawLoupe(mainCtx, backing, { x: state.drag.vx, y: state.drag.vy }, backing.width, backing.height);
  }
}

function canvasViewPoint(ev) {
  const rect = mainCanvas.getBoundingClientRect();
  return {
    x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * mainCanvas.width,
    y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * mainCanvas.height
  };
}

function hitRadiusView() {
  const rect = mainCanvas.getBoundingClientRect();
  const pxPerDisplay = mainCanvas.width / Math.max(1, rect.width);
  return 24 * pxPerDisplay;
}

mainCanvas.addEventListener('pointerdown', ev => {
  if (!state.imgCanvas) return;
  ev.preventDefault();
  mainCanvas.setPointerCapture(ev.pointerId);
  const vp = canvasViewPoint(ev);
  const r = hitRadiusView();

  // Check card corner drag first when not in flat view.
  if (!state.viewFlat && state.mode === 'corners') {
    let bestIdx = -1;
    let bestDist = r * 1.25;
    state.corners.forEach((c, idx) => {
      const d = Math.hypot(vp.x - c.x, vp.y - c.y);
      if (d < bestDist) { bestDist = d; bestIdx = idx; }
    });
    if (bestIdx >= 0) {
      state.drag = { type: 'corner', index: bestIdx, vx: vp.x, vy: vp.y };
      renderCanvas();
      return;
    }
  }

  // Check existing measurement endpoint drag.
  if (state.mode === 'measure') {
    for (let i = state.measurements.length - 1; i >= 0; i--) {
      for (const end of ['p1', 'p2']) {
        const ep = srcToView(state.measurements[i][end]);
        if (Math.hypot(vp.x - ep.x, vp.y - ep.y) < r) {
          state.drag = { type: 'end', index: i, end, vx: vp.x, vy: vp.y };
          renderCanvas();
          return;
        }
      }
    }
    // Touch-down preview with live 3× loupe; commit point on pointerup.
    const clamped = clampSrc(viewToSrc(vp));
    state.drag = { type: 'place', vx: vp.x, vy: vp.y, sp: clamped };
    renderCanvas();
  }
});

function clampSrc(p) {
  return {
    x: Math.max(0, Math.min(state.imgW, p.x)),
    y: Math.max(0, Math.min(state.imgH, p.y))
  };
}

mainCanvas.addEventListener('pointermove', ev => {
  if (!state.drag) return;
  const vp = canvasViewPoint(ev);
  state.drag.vx = Math.max(0, Math.min(mainCanvas.width, vp.x));
  state.drag.vy = Math.max(0, Math.min(mainCanvas.height, vp.y));
  if (state.drag.type === 'corner') {
    state.corners[state.drag.index] = clampSrc({ x: vp.x, y: vp.y });
    recomputeCalibration();
  } else if (state.drag.type === 'end') {
    state.measurements[state.drag.index][state.drag.end] = clampSrc(viewToSrc(vp));
    renderMeasureList();
  } else if (state.drag.type === 'place') {
    state.drag.sp = clampSrc(viewToSrc({ x: state.drag.vx, y: state.drag.vy }));
  }
  renderCanvas();
});

function endDrag(ev, commit) {
  if (!state.drag) return;
  const drag = state.drag;
  if (ev.pointerId !== undefined && mainCanvas.hasPointerCapture?.(ev.pointerId)) {
    mainCanvas.releasePointerCapture(ev.pointerId);
  }
  state.drag = null;
  if (commit && drag.type === 'place' && drag.sp) {
    const clamped = drag.sp;
    if (!state.pendingPt) {
      state.pendingPt = clamped;
    } else {
      if (Math.hypot(clamped.x - state.pendingPt.x, clamped.y - state.pendingPt.y) > 4) {
        state.measurements.push({
          id: 'm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          label: '',
          p1: state.pendingPt,
          p2: clamped
        });
      }
      state.pendingPt = null;
      renderMeasureList();
    }
    syncModeUI();
  }
  renderCanvas();
}
mainCanvas.addEventListener('pointerup', ev => endDrag(ev, true));
mainCanvas.addEventListener('pointercancel', ev => endDrag(ev, false));

// --- Measurements list UI ---
function computedMeasurements() {
  return state.measurements.map(m => {
    const r = BoothHomography.measureMm(state.cal, m.p1, m.p2);
    return {
      id: m.id,
      label: m.label || '',
      length: r ? r.length : 0,
      dx: r ? r.dx : 0,
      dy: r ? r.dy : 0
    };
  });
}

function renderMeasureList() {
  const list = el('measureList');
  list.replaceChildren();
  el('measureEmpty').hidden = state.measurements.length > 0;
  const items = computedMeasurements();
  items.forEach((m, i) => {
    const row = document.createElement('div');
    row.className = 'measure-item';

    const tag = document.createElement('span');
    tag.className = 'measure-id';
    tag.textContent = `L${i + 1}`;

    const meta = document.createElement('div');
    meta.className = 'measure-meta';
    const valRow = document.createElement('div');
    valRow.className = 'measure-val';
    valRow.textContent = state.cal?.ok ? `${m.length.toFixed(1)} mm` : '—';
    const delta = document.createElement('span');
    delta.className = 'measure-delta';
    delta.textContent = state.cal?.ok ? `Δ${m.dx.toFixed(1)}×${m.dy.toFixed(1)}` : '';
    valRow.append(delta);

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 24;
    input.placeholder = t('labelPlaceholder');
    input.value = m.label;
    input.oninput = () => {
      state.measurements[i].label = input.value;
    };
    meta.append(valRow, input);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'measure-del';
    del.textContent = '×';
    del.setAttribute('aria-label', `${t('delLine')} L${i + 1}`);
    del.onclick = () => {
      state.undoSnapshot = {
        ...(state.undoSnapshot || {}),
        measurements: state.measurements.map(item => ({ ...item, p1: { ...item.p1 }, p2: { ...item.p2 } }))
      };
      state.measurements.splice(i, 1);
      syncModeUI();
      renderMeasureList();
      renderCanvas();
      showToast(t('toastCleared'));
    };
    row.append(tag, meta, del);
    list.append(row);
  });
}

// --- Stage 3: Contact Form & Spec Card Export ---
const fieldMap = [
  ['inSampleName', 'sampleName'],
  ['inCompany', 'company'],
  ['inName', 'name'],
  ['inTitle', 'title'],
  ['inPhone', 'phone'],
  ['inEmail', 'email'],
  ['inQty', 'qty'],
  ['inDueDate', 'dueDate'],
  ['inNotes', 'notes']
];

let exportPreviewTimer = null;
function scheduleExportPreview() {
  clearTimeout(exportPreviewTimer);
  exportPreviewTimer = setTimeout(() => {
    if (state.stage === 'export' && state.imgCanvas) renderExportPreview();
  }, 120);
}

function syncFormFromState() {
  for (const [id, key] of fieldMap) el(id).value = state.contact[key] || '';
}
for (const [id, key] of fieldMap) {
  el(id).addEventListener('input', () => {
    state.contact[key] = el(id).value;
    if (!state.isDemo) saveDraft();
    if (state.stage === 'export' && state.imgCanvas) scheduleExportPreview();
  });
}

function buildAnnotatedExportCanvas() {
  const backing = activeBacking();
  const c = document.createElement('canvas');
  c.width = backing.width;
  c.height = backing.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(backing, 0, 0);
  drawAnnotations(ctx, c.width, c.height, false);
  return c;
}

function renderExportPreview() {
  if (!state.imgCanvas) return;
  const cardCrop = buildCardCropCanvas();
  if (cardCrop) {
    cardCropCanvas.width = cardCrop.width;
    cardCropCanvas.height = cardCrop.height;
    cardCropCanvas.getContext('2d').drawImage(cardCrop, 0, 0);
    el('cardCropWrap').hidden = false;
  } else {
    el('cardCropWrap').hidden = true;
  }
  const annotated = buildAnnotatedExportCanvas();
  const labels = {
    brand: t('appTitle'),
    specTitle: t('specTitle'),
    lowAccStamp: t('lowAccStamp'),
    colId: t('colId'),
    colLabel: t('colLabel'),
    colLen: t('colLen'),
    noDims: t('noDims'),
    contactHeader: t('contactHeader'),
    fName: t('fName'),
    fPhone: t('fPhone'),
    fEmail: t('fEmail'),
    fQty: t('fQty'),
    fDue: t('fDue'),
    fNotes: t('fNotes'),
    footerNote: t('footerNote')
  };
  const spec = BoothExport.drawSpecCardCanvas({
    annotatedCanvas: annotated,
    cardCropCanvas: cardCrop,
    calibration: state.cal,
    cardLabel: getCardLabel(),
    measurements: computedMeasurements(),
    contact: state.contact,
    labels,
    timestampText: new Date().toISOString().slice(0, 16).replace('T', ' ')
  });
  specPreviewCanvas.width = spec.width;
  specPreviewCanvas.height = spec.height;
  specPreviewCanvas.getContext('2d').drawImage(spec, 0, 0);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  showToast(`${t('toastSaved')}: ${filename}`);
}

el('btnDownloadPng').onclick = () => {
  if (!state.imgCanvas) return;
  renderExportPreview();
  const slug = BoothExport.safeSlug(state.contact.sampleName || state.contact.company);
  specPreviewCanvas.toBlob(blob => {
    if (blob) triggerDownload(blob, `booth-caliper-${slug}.png`);
  }, 'image/png');
};

el('btnCopySummary').onclick = async () => {
  const labels = {
    specTitle: t('specTitle'),
    contactHeader: t('contactHeader'),
    fPhone: t('fPhone'),
    fEmail: t('fEmail'),
    fQty: t('fQty'),
    fDue: t('fDue'),
    fNotes: t('fNotes')
  };
  const summary = BoothExport.buildPlainSummary(state.contact, computedMeasurements(), getCardLabel(), labels);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(summary);
      showToast(t('toastSummaryCopied'));
      return;
    }
  } catch {}
  const ta = document.createElement('textarea');
  ta.value = summary;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.append(ta);
  ta.select();
  try { document.execCommand('copy'); } catch {}
  ta.remove();
  showToast(t('toastSummaryCopied'));
};

function updateShareButton() {
  let supported = false;
  try {
    if (typeof navigator.canShare === 'function' && typeof File === 'function') {
      supported = navigator.canShare({ files: [new File([''], 's.png', { type: 'image/png' })] });
    }
  } catch {
    supported = false;
  }
  el('btnSharePng').hidden = !supported;
}

el('btnSharePng').onclick = () => {
  if (!state.imgCanvas) return;
  renderExportPreview();
  const slug = BoothExport.safeSlug(state.contact.sampleName || state.contact.company);
  const filename = `booth-caliper-${slug}.png`;
  specPreviewCanvas.toBlob(async blob => {
    if (!blob) return;
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ title: state.contact.sampleName || t('appTitle'), files: [file] });
        showToast(t('toastCopied'));
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    triggerDownload(blob, filename);
  }, 'image/png');
};

el('btnDownloadVcf').onclick = () => {
  const vcf = BoothExport.buildVCard(state.contact, computedMeasurements(), getCardLabel());
  const slug = BoothExport.safeSlug(state.contact.name || state.contact.company);
  triggerDownload(new Blob([vcf], { type: 'text/vcard;charset=utf-8' }), `booth-caliper-${slug}.vcf`);
};

el('btnDownloadIcs').onclick = () => {
  const ics = BoothExport.buildICS(state.contact, computedMeasurements(), getCardLabel());
  const slug = BoothExport.safeSlug(state.contact.sampleName || state.contact.company);
  triggerDownload(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), `booth-caliper-${slug}.ics`);
};

function resetAllState(keepUndo) {
  if (keepUndo) {
    state.undoSnapshot = {
      measurements: state.measurements.map(m => ({ ...m, p1: { ...m.p1 }, p2: { ...m.p2 } })),
      contact: { ...state.contact }
    };
    el('btnUndoReset').hidden = false;
  } else {
    state.undoSnapshot = null;
    el('btnUndoReset').hidden = true;
  }
  state.measurements = [];
  state.pendingPt = null;
  state.contact = {
    sampleName: '', company: '', name: '', title: '', phone: '', email: '', qty: '',
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    notes: ''
  };
  saveDraft();
  syncFormFromState();
  renderMeasureList();
  renderCanvas();
  if (state.stage === 'export' && state.imgCanvas) renderExportPreview();
}

el('btnNewSample').onclick = () => {
  resetAllState(true);
  showToast(t('toastCleared'));
};
el('btnUndoReset').onclick = () => {
  if (!state.undoSnapshot) return;
  if (state.undoSnapshot.measurements) state.measurements = state.undoSnapshot.measurements;
  if (state.undoSnapshot.contact) {
    state.contact = state.undoSnapshot.contact;
    saveDraft();
    syncFormFromState();
  }
  state.undoSnapshot = null;
  el('btnUndoReset').hidden = true;
  syncModeUI();
  renderMeasureList();
  renderCanvas();
  if (state.stage === 'export' && state.imgCanvas) renderExportPreview();
  showToast(t('toastRestored'));
};

// Boot
loadDraft();
el('cardPresetMeasure').value = state.preset;
updateShareButton();
translate();
syncFormFromState();
