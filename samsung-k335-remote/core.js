// Logique pure de la télécommande du Samsung HW-K335 (sans DOM).
//
// reduce(état, action) renvoie { state, presses, error? } :
//   - state   : nouvel état (l'état d'entrée n'est jamais modifié) ;
//   - presses : appuis de télécommande à envoyer à la barre, dans l'ordre ;
//   - error   : message si l'action est refusée (aucun appui envoyé).
//
// Fonctions et plages : manuel Samsung HW-K335 (AH68-03017A-02).
// Les valeurs marquées « à confirmer » sont des hypothèses non documentées.

export const SOURCES = ['D.IN', 'AUX', 'BT', 'TV', 'USB'];
export const SOUND_MODES = ['STANDARD', 'MUSIC', 'CLEAR VOICE', 'SPORTS', 'MOVIE', 'NIGHT'];
export const REPEAT_MODES = ['OFF', 'TRACK', 'ALL', 'RANDOM'];
export const TONES = ['treble', 'bass', 'subwoofer', 'audioSync'];
export const TONE_LABELS = {
  treble: 'Aigus',
  bass: 'Basses',
  subwoofer: 'Caisson',
  audioSync: 'Synchro audio',
};
export const EQ_BANDS = ['150 Hz', '300 Hz', '600 Hz', '1,2 kHz', '2,5 kHz', '5 kHz', '10 kHz'];
export const RANGES = {
  treble: [-6, 6],
  bass: [-6, 6],
  subwoofer: [-12, 6],
  audioSync: [0, 300], // millisecondes
  eq: [-6, 6],
};
export const VOLUME_RANGE = [0, 40];   // à confirmer : le manuel ne donne pas l'échelle de l'afficheur
export const AUDIO_SYNC_STEP_MS = 10;  // à confirmer : pas réel de la synchro audio

// Touches logiques à apprendre (une entrée par bouton de la télécommande d'origine).
export const KEYS = [
  'POWER', 'SOURCE', 'VOL_UP', 'VOL_DOWN', 'MUTE',
  'SOUND', 'SOUND_EFFECT', 'SOUND_CONTROL', 'TONE_UP', 'TONE_DOWN',
  'PLAY_PAUSE', 'PREV', 'NEXT', 'REPEAT', 'BT_POWER', 'T_BUTTON',
];

const STANDBY_ALLOWED = new Set(['power', 'drc', 'btPower']);
const TV_REMOTE_ALLOWED = new Set(['volume', 'mute', 'tvRemote']);
const EQ_INDEX = EQ_BANDS.map((_, i) => i);

export function clamp(value, [min, max]) {
  return Math.min(max, Math.max(min, value));
}

// Nombre d'appuis « suivant » nécessaires pour aller de `from` à `to` (cycle).
export function forwardSteps(list, from, to) {
  const n = list.length;
  return (((list.indexOf(to) - list.indexOf(from)) % n) + n) % n;
}

const tap = (key) => ({ key });
const hold = (key) => ({ key, hold: true });
const times = (n, press) => Array.from({ length: n }, () => ({ ...press }));

export function initialState() {
  return {
    power: false,            // false = veille
    source: 'D.IN',
    volume: 15,
    muted: false,
    soundMode: 'STANDARD',
    surround: false,
    autoPowerLink: false,    // uniquement en D.IN
    drc: false,              // activable en veille uniquement
    tone: { treble: 0, bass: 0, subwoofer: 0, audioSync: 0 },
    toneSelected: 'treble',
    eq: [0, 0, 0, 0, 0, 0, 0],
    eqMode: false,
    eqBand: 0,
    playing: false,          // lecture USB
    repeat: 'OFF',
    autoPowerDown: false,    // uniquement en AUX
    btPowerOn: false,        // Bluetooth POWER ON
    tvRemote: false,         // mode télécommande TV (volume + muet seulement)
  };
}

export function reduce(state, action) {
  const ok = (next, presses = []) => ({ state: next, presses });
  const fail = (error) => ({ state, presses: [], error });

  if (!action || typeof action.type !== 'string') return fail('Action invalide.');
  if (!state.power && !STANDBY_ALLOWED.has(action.type)) {
    return fail('La barre est en veille : allumez-la d’abord.');
  }
  if (state.tvRemote && !TV_REMOTE_ALLOWED.has(action.type)) {
    return fail('Mode télécommande TV actif : seuls le volume et le muet répondent.');
  }

  switch (action.type) {
    case 'power':
      return ok({ ...state, power: !state.power }, [tap('POWER')]);

    case 'source': {
      const target = action.target ?? SOURCES[(SOURCES.indexOf(state.source) + 1) % SOURCES.length];
      if (!SOURCES.includes(target)) return fail(`Source inconnue : ${target}`);
      return ok(
        { ...state, source: target },
        times(forwardSteps(SOURCES, state.source, target), tap('SOURCE')),
      );
    }

    case 'volume': {
      const dir = action.delta > 0 ? 1 : -1;
      const next = clamp(state.volume + dir, VOLUME_RANGE);
      if (next === state.volume) return fail('Volume à la limite.');
      return ok({ ...state, volume: next }, [tap(dir > 0 ? 'VOL_UP' : 'VOL_DOWN')]);
    }

    case 'mute':
      return ok({ ...state, muted: !state.muted }, [tap('MUTE')]);

    case 'soundMode': {
      if (!SOUND_MODES.includes(action.target)) return fail(`Mode son inconnu : ${action.target}`);
      return ok(
        { ...state, soundMode: action.target },
        times(forwardSteps(SOUND_MODES, state.soundMode, action.target), tap('SOUND_EFFECT')),
      );
    }

    case 'surround':
      return ok({ ...state, surround: !state.surround }, [tap('SOUND')]);

    case 'autoPowerLink':
      if (state.source !== 'D.IN') return fail('Auto Power Link : disponible uniquement en entrée D.IN (optique).');
      return ok({ ...state, autoPowerLink: !state.autoPowerLink }, [hold('T_BUTTON')]);

    case 'drc':
      if (state.power) return fail('DRC : à activer uniquement lorsque la barre est en veille.');
      return ok({ ...state, drc: !state.drc }, [hold('SOUND_EFFECT')]);

    case 'tvRemote':
      return ok({ ...state, tvRemote: !state.tvRemote }, [hold('SOUND')]);

    case 'btPower':
      return ok({ ...state, btPowerOn: !state.btPowerOn }, [tap('BT_POWER')]);

    case 'selectTone': {
      if (!TONES.includes(action.target)) return fail(`Réglage inconnu : ${action.target}`);
      return ok(
        { ...state, toneSelected: action.target },
        times(forwardSteps(TONES, state.toneSelected, action.target), tap('SOUND_CONTROL')),
      );
    }

    case 'adjustTone': {
      const tone = action.tone ?? state.toneSelected;
      if (!TONES.includes(tone)) return fail(`Réglage inconnu : ${tone}`);
      const step = tone === 'audioSync' ? AUDIO_SYNC_STEP_MS : 1;
      const current = state.tone[tone];
      const next = clamp(current + action.delta * step, RANGES[tone]);
      const units = Math.abs(next - current) / step;
      if (units === 0) return fail('Valeur à la limite.');
      const nav = times(forwardSteps(TONES, state.toneSelected, tone), tap('SOUND_CONTROL'));
      const adjust = times(units, tap(action.delta > 0 ? 'TONE_UP' : 'TONE_DOWN'));
      return ok(
        { ...state, toneSelected: tone, tone: { ...state.tone, [tone]: next } },
        [...nav, ...adjust],
      );
    }

    case 'eqEnter':
      if (state.eqMode) return fail('Égaliseur déjà actif.');
      return ok({ ...state, eqMode: true }, [hold('SOUND_CONTROL')]);

    case 'eqExit':
      // Pas d'appui documenté pour quitter : on met seulement l'application à jour.
      return ok({ ...state, eqMode: false });

    case 'eqSelect': {
      if (!state.eqMode) return fail('Entrez d’abord en mode égaliseur (appui long).');
      const band = action.band ?? state.eqBand;
      if (!EQ_INDEX.includes(band)) return fail(`Bande inconnue : ${band}`);
      return ok(
        { ...state, eqBand: band },
        times(forwardSteps(EQ_INDEX, state.eqBand, band), tap('SOUND_CONTROL')),
      );
    }

    case 'eqAdjust': {
      if (!state.eqMode) return fail('Entrez d’abord en mode égaliseur (appui long).');
      const band = action.band ?? state.eqBand;
      if (!EQ_INDEX.includes(band)) return fail(`Bande inconnue : ${band}`);
      const current = state.eq[band];
      const next = clamp(current + action.delta, RANGES.eq);
      const units = Math.abs(next - current);
      if (units === 0) return fail('Valeur à la limite.');
      const eq = [...state.eq];
      eq[band] = next;
      const nav = times(forwardSteps(EQ_INDEX, state.eqBand, band), tap('SOUND_CONTROL'));
      const adjust = times(units, tap(action.delta > 0 ? 'TONE_UP' : 'TONE_DOWN'));
      return ok({ ...state, eq, eqBand: band }, [...nav, ...adjust]);
    }

    case 'play':
      if (state.source !== 'USB') return fail('Lecture : disponible uniquement en entrée USB.');
      return ok({ ...state, playing: !state.playing }, [tap('PLAY_PAUSE')]);

    case 'prev':
      if (state.source !== 'USB') return fail('Lecture : disponible uniquement en entrée USB.');
      return ok(state, [tap('PREV')]);

    case 'next':
      if (state.source !== 'USB') return fail('Lecture : disponible uniquement en entrée USB.');
      return ok(state, [tap('NEXT')]);

    case 'repeat': {
      if (state.source !== 'USB') return fail('Répétition : disponible uniquement en entrée USB.');
      if (!REPEAT_MODES.includes(action.target)) return fail(`Mode répétition inconnu : ${action.target}`);
      return ok(
        { ...state, repeat: action.target },
        times(forwardSteps(REPEAT_MODES, state.repeat, action.target), tap('REPEAT')),
      );
    }

    case 'autoPowerDown':
      if (state.source !== 'AUX') return fail('Arrêt automatique : disponible uniquement en entrée AUX.');
      return ok({ ...state, autoPowerDown: !state.autoPowerDown }, [hold('PLAY_PAUSE')]);

    default:
      return fail(`Action inconnue : ${action.type}`);
  }
}
