import {
  reduce, initialState, SOURCES, SOUND_MODES, REPEAT_MODES, TONES, TONE_LABELS,
  EQ_BANDS, RANGES, VOLUME_RANGE, KEYS,
} from './core.js';

// ---------- Stockage local (préférences par appareil uniquement) ----------
const STORE_KEY = 'k335-remote:v1';
function readStore() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) ?? {}; } catch { return {}; }
}
function writeStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      mode: settings.mode, irUrl: settings.irUrl, gapMs: settings.gapMs, state,
    }));
  } catch { /* stockage indisponible : l'application fonctionne sans */ }
}

const stored = readStore();
const settings = {
  mode: stored.mode === 'ir' ? 'ir' : 'simulation',
  irUrl: typeof stored.irUrl === 'string' ? stored.irUrl : '',
  gapMs: Number.isFinite(stored.gapMs) ? stored.gapMs : 150,
};
let state = stored.state ?? initialState();

// ---------- Utilitaires ----------
const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const signed = (v) => (v > 0 ? `+${v}` : `${v}`);

function toast(message, kind = 'warn') {
  const el = $('#toast');
  el.textContent = message;
  el.className = `toast${kind === 'err' ? ' err' : ''}`;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 4000);
}

function log(line) {
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString('fr-FR')}  ${line}`;
  const list = $('#log');
  list.prepend(li);
  while (list.children.length > 60) list.lastElementChild.remove();
}

// ---------- Transport : simulation ou émetteur IR HTTP ----------
// Contrat attendu de l'émetteur IR (voir README) :
//   POST {irUrl}/ir  Content-Type: application/json
//   corps : { "key": "VOL_UP", "hold": false, "code": "<code appris>", "protocol": "..." }
//   réponse : 2xx si le signal a été émis.
async function sendPress(press, codeTable) {
  const label = `${press.key}${press.hold ? ' (appui long)' : ''}`;
  if (settings.mode === 'simulation') {
    log(`[simulation] ${label}`);
    return;
  }
  const code = codeTable.codes?.[press.key];
  if (!code) throw new Error(`Code IR non appris pour ${press.key}. Voir codes.json.`);
  const base = settings.irUrl.replace(/\/+$/, '');
  if (!base) throw new Error('Adresse de l’émetteur IR non renseignée.');
  const res = await fetch(`${base}/ir`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: press.key, hold: !!press.hold, code, protocol: codeTable.protocole }),
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`Émetteur IR : erreur HTTP ${res.status}`);
  log(`[IR] ${label}`);
}

let codeTable = {};
async function loadCodes() {
  try {
    const res = await fetch('codes.json', { cache: 'no-cache' });
    codeTable = await res.json();
  } catch {
    codeTable = {};
  }
  const learned = KEYS.filter((k) => codeTable.codes?.[k]).length;
  $('#codes-status').textContent =
    `Codes IR appris : ${learned} / ${KEYS.length}. ` +
    (learned === KEYS.length ? '' : 'Les touches sans code ne seront pas émises en mode IR.');
}

// ---------- File de commandes ----------
// Les actions sont exécutées une à une, dans l'ordre des clics ; chacune est
// calculée à partir de l'état le plus récent.
const queue = [];
const MAX_QUEUE = 30;
let draining = false;

function dispatch(action) {
  if (queue.length >= MAX_QUEUE) { toast('Trop d’appuis en attente, patientez.'); return; }
  queue.push(action);
  if (!draining) drain();
}

async function drain() {
  draining = true;
  while (queue.length) {
    await runAction(queue.shift());
  }
  draining = false;
}

async function runAction(action) {
  const { state: next, presses, error } = reduce(state, action);
  if (error) { toast(error); return; }
  const previous = state;
  state = next; // mise à jour optimiste
  writeStore();
  render();
  try {
    for (const press of presses) {
      await sendPress(press, codeTable);
      await sleep(settings.gapMs);
    }
  } catch (err) {
    state = previous; // rien n'est supposé changé si l'émission échoue
    toast(err.message, 'err');
    log(`[erreur] ${err.message}`);
    queue.length = 0;  // on annule les appuis suivants après une erreur
  } finally {
    writeStore();
    render();
  }
}

// ---------- Construction de l'interface ----------
function buildChips() {
  const chip = (action, value, label) =>
    `<button class="chip" data-action="${action}" data-target="${value}">${label ?? value}</button>`;
  $('#sources').innerHTML = SOURCES.map((s) => chip('source', s)).join('');
  $('#sound-modes').innerHTML = SOUND_MODES.map((m) => chip('soundMode', m)).join('');
  $('#repeat-modes').innerHTML = REPEAT_MODES.map((m) => chip('repeat', m)).join('');
  $('#tones').innerHTML = TONES.map((t) => chip('selectTone', t, TONE_LABELS[t])).join('');
  $('#eq-bands').innerHTML = EQ_BANDS.map((b, i) =>
    `<button class="chip" data-action="eqSelect" data-band="${i}" data-target="${i}">${b}<small data-eq-value="${i}">0</small></button>`,
  ).join('');
  $('#tone-values').innerHTML = TONES.map((t) =>
    `<div><dt>${TONE_LABELS[t]}</dt><dd data-tone-value="${t}">0</dd></div>`,
  ).join('');
}

// ---------- Rendu ----------
const ACTIVE = {
  source: () => state.source,
  soundMode: () => state.soundMode,
  repeat: () => state.repeat,
  selectTone: () => state.toneSelected,
  eqSelect: () => String(state.eqBand),
};
const toggle = (sel, on) => {
  const el = $(sel);
  if (!el) return;
  el.setAttribute('aria-pressed', String(on));
};

function render() {
  const volText = state.muted ? 'Muet' : `${state.volume}`;
  $('#status').textContent = state.power
    ? `Allumée · ${state.source} · ${state.tvRemote ? 'Mode TV · ' : ''}volume ${volText}`
    : 'En veille';
  const power = $('#btn-power');
  power.setAttribute('aria-pressed', String(state.power));
  power.classList.toggle('on', state.power);
  power.textContent = state.power ? 'Éteindre (veille)' : 'Allumer';

  $('#vol-value').textContent = state.muted ? 'Muet' : state.volume;
  toggle('#btn-mute', state.muted);
  toggle('#btn-surround', state.surround);
  toggle('#btn-apl', state.autoPowerLink);
  toggle('#btn-drc', state.drc);
  toggle('#btn-play', state.playing);
  toggle('#btn-bt-power', state.btPowerOn);
  toggle('#btn-tv-remote', state.tvRemote);
  toggle('#btn-apd', state.autoPowerDown);
  toggle('#btn-eq-enter', state.eqMode);
  $('#btn-tv-remote').textContent = state.tvRemote ? 'Désactiver (appui long SOUND)' : 'Activer (appui long SOUND)';
  $('#btn-eq-enter').textContent = state.eqMode ? 'Égaliseur actif' : 'Entrer (appui long SOUND CONTROL)';

  document.querySelectorAll('[data-target][data-action]').forEach((el) => {
    const read = ACTIVE[el.dataset.action];
    if (read) el.classList.toggle('on', el.dataset.target === read());
  });

  $('#tone-value').textContent = `${TONE_LABELS[state.toneSelected]} ${signed(state.tone[state.toneSelected])}`;
  TONES.forEach((t) => {
    const v = state.tone[t];
    document.querySelector(`[data-tone-value="${t}"]`).textContent = t === 'audioSync' ? `${v} ms` : signed(v);
  });
  $('#eq-value').textContent = `${EQ_BANDS[state.eqBand]} ${signed(state.eq[state.eqBand])}`;
  state.eq.forEach((v, i) => {
    document.querySelector(`[data-eq-value="${i}"]`).textContent = signed(v);
  });

  document.body.classList.toggle('standby', !state.power);
  document.body.classList.toggle('tv-remote', state.tvRemote);
  document.querySelectorAll('[data-needs]').forEach((sec) => {
    sec.classList.toggle('dim', sec.dataset.needs !== state.source);
  });
  $('#btn-apl').classList.toggle('dim', state.source !== 'D.IN');
}

// ---------- Événements ----------
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const d = el.dataset;
  const action = { type: d.action };
  if (d.target !== undefined) action.target = d.target;
  if (d.delta !== undefined) action.delta = Number(d.delta);
  if (d.band !== undefined) action.band = Number(d.band);
  if (d.tone !== undefined) action.tone = d.tone;
  dispatch(action);
});

function syncSettingsForm() {
  $('#set-mode').value = settings.mode;
  $('#set-url').value = settings.irUrl;
  $('#set-gap').value = settings.gapMs;
}
$('#settings').addEventListener('submit', (ev) => {
  ev.preventDefault();
  settings.mode = $('#set-mode').value === 'ir' ? 'ir' : 'simulation';
  settings.irUrl = $('#set-url').value.trim();
  settings.gapMs = Math.min(1000, Math.max(50, Number($('#set-gap').value) || 150));
  writeStore();
  toast('Réglages enregistrés.');
});
$('#btn-reset').addEventListener('click', () => {
  if (!confirm('Réinitialiser l’état mémorisé de l’application ?')) return;
  state = initialState();
  writeStore();
  render();
});

// ---------- Démarrage ----------
buildChips();
syncSettingsForm();
render();
loadCodes();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
