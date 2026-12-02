import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  reduce, initialState, forwardSteps, KEYS, VOLUME_RANGE, AUDIO_SYNC_STEP_MS,
} from '../core.js';

const here = dirname(fileURLToPath(import.meta.url));
const on = (overrides = {}) => ({ ...initialState(), power: true, ...overrides });

test('codes.json couvre toutes les touches logiques', () => {
  const { codes } = JSON.parse(readFileSync(join(here, '..', 'codes.json'), 'utf8'));
  for (const key of KEYS) assert.ok(key in codes, `touche absente : ${key}`);
});

test('forwardSteps boucle sur la liste', () => {
  const list = ['a', 'b', 'c'];
  assert.equal(forwardSteps(list, 'a', 'a'), 0);
  assert.equal(forwardSteps(list, 'a', 'c'), 2);
  assert.equal(forwardSteps(list, 'c', 'a'), 1);
});

test('la barre en veille refuse le volume', () => {
  const r = reduce(initialState(), { type: 'volume', delta: 1 });
  assert.match(r.error, /veille/);
  assert.equal(r.presses.length, 0);
});

test('marche / veille envoie POWER et bascule l’état', () => {
  const r = reduce(initialState(), { type: 'power' });
  assert.deepEqual(r.presses, [{ key: 'POWER' }]);
  assert.equal(r.state.power, true);
});

test('volume borné aux limites', () => {
  const max = on({ volume: VOLUME_RANGE[1] });
  assert.match(reduce(max, { type: 'volume', delta: 1 }).error, /limite/);
  const up = reduce(on({ volume: 10 }), { type: 'volume', delta: 1 });
  assert.deepEqual(up.presses, [{ key: 'VOL_UP' }]);
  assert.equal(up.state.volume, 11);
});

test('mode son : appuis SOUND_EFFECT jusqu’à MOVIE', () => {
  const r = reduce(on(), { type: 'soundMode', target: 'MOVIE' });
  assert.equal(r.presses.length, 4);
  assert.ok(r.presses.every((p) => p.key === 'SOUND_EFFECT'));
  assert.equal(r.state.soundMode, 'MOVIE');
});

test('source : cycle complet et retour à D.IN', () => {
  const r = reduce(on({ source: 'USB' }), { type: 'source' });
  assert.equal(r.state.source, 'D.IN');
  assert.equal(r.presses.length, 1);
  const toUsb = reduce(on(), { type: 'source', target: 'USB' });
  assert.equal(toUsb.presses.length, 4);
});

test('mode télécommande TV : seuls volume et muet répondent', () => {
  const s = on({ tvRemote: true });
  assert.match(reduce(s, { type: 'source' }).error, /TV/);
  assert.equal(reduce(s, { type: 'mute' }).presses[0].key, 'MUTE');
  assert.equal(reduce(s, { type: 'volume', delta: -1 }).presses[0].key, 'VOL_DOWN');
});

test('Auto Power Link uniquement en D.IN', () => {
  assert.match(reduce(on({ source: 'AUX' }), { type: 'autoPowerLink' }).error, /D\.IN/);
  const r = reduce(on({ source: 'D.IN' }), { type: 'autoPowerLink' });
  assert.deepEqual(r.presses, [{ key: 'T_BUTTON', hold: true }]);
});

test('DRC uniquement en veille', () => {
  assert.match(reduce(on(), { type: 'drc' }).error, /veille/);
  const r = reduce(initialState(), { type: 'drc' });
  assert.equal(r.state.drc, true);
});

test('synchro audio : pas de 10 ms, borné à 300 ms', () => {
  const r = reduce(on(), { type: 'adjustTone', tone: 'audioSync', delta: 1 });
  assert.equal(r.state.tone.audioSync, AUDIO_SYNC_STEP_MS);
  const cap = on({ tone: { treble: 0, bass: 0, subwoofer: 0, audioSync: 300 }, toneSelected: 'audioSync' });
  assert.match(reduce(cap, { type: 'adjustTone', tone: 'audioSync', delta: 1 }).error, /limite/);
});

test('réglage des basses : sélection puis appuis TONE', () => {
  const r = reduce(on(), { type: 'adjustTone', tone: 'bass', delta: -1 });
  assert.equal(r.state.tone.bass, -1);
  assert.equal(r.presses.filter((p) => p.key === 'SOUND_CONTROL').length, 1);
  assert.equal(r.presses.filter((p) => p.key === 'TONE_DOWN').length, 1);
});

test('caisson : limite basse à -12', () => {
  const s = on({ toneSelected: 'subwoofer', tone: { treble: 0, bass: 0, subwoofer: -12, audioSync: 0 } });
  assert.match(reduce(s, { type: 'adjustTone', tone: 'subwoofer', delta: -1 }).error, /limite/);
});

test('égaliseur : exige le mode, puis ajuste une bande', () => {
  assert.match(reduce(on(), { type: 'eqAdjust', band: 0, delta: 1 }).error, /égaliseur/);
  const entered = reduce(on(), { type: 'eqEnter' });
  assert.deepEqual(entered.presses, [{ key: 'SOUND_CONTROL', hold: true }]);
  const r = reduce(entered.state, { type: 'eqAdjust', band: 2, delta: 2 });
  assert.equal(r.state.eq[2], 2);
  assert.equal(r.presses.filter((p) => p.key === 'TONE_UP').length, 2);
});

test('lecture : réservée à l’entrée USB', () => {
  assert.match(reduce(on({ source: 'BT' }), { type: 'play' }).error, /USB/);
  assert.equal(reduce(on({ source: 'USB' }), { type: 'play' }).presses[0].key, 'PLAY_PAUSE');
});

test('répétition : cycle OFF → ALL', () => {
  const r = reduce(on({ source: 'USB' }), { type: 'repeat', target: 'ALL' });
  assert.equal(r.presses.length, 2);
  assert.equal(r.state.repeat, 'ALL');
});

test('arrêt automatique : uniquement en AUX, appui long', () => {
  assert.match(reduce(on({ source: 'USB' }), { type: 'autoPowerDown' }).error, /AUX/);
  const r = reduce(on({ source: 'AUX' }), { type: 'autoPowerDown' });
  assert.deepEqual(r.presses, [{ key: 'PLAY_PAUSE', hold: true }]);
});

test('reduce ne modifie jamais l’état d’entrée', () => {
  const s = on();
  const snapshot = JSON.stringify(s);
  reduce(s, { type: 'adjustTone', tone: 'treble', delta: 1 });
  reduce(s, { type: 'volume', delta: 1 });
  assert.equal(JSON.stringify(s), snapshot);
});
