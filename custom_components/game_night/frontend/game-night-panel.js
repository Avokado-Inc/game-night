/**
 * Game Night panel.
 *
 * Shared between phones (read from sensor.game_night, changed through game_night.* services):
 * players, scores, turn order, session clock.
 * Local to each phone: dice, letters, timer, "pick a player", score step.
 *
 * Looks like Home Assistant: ha-card, ha-button, ha-icon, ha-menu-button, theme variables.
 */

const DOMAIN = 'game_night';
const ENTITY = 'sensor.game_night';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const pad = (n) => String(n).padStart(2, '0');
const clock = (secs) => `${pad(Math.floor(secs / 3600))}:${pad(Math.floor((secs % 3600) / 60))}:${pad(secs % 60)}`;
const rand = (n) => Math.floor(Math.random() * n);

// ── Translations ────────────────────────────────────────────────────────────
// The panel follows the language the user chose in Home Assistant (hass.language).
// To add a language: add a block here (and one in translations/ and TITLES in __init__.py).
const STRINGS = {
  en: {
    title: 'Game Night',
    dice: 'Dice', roll: 'Roll', diceMinus: 'One die less', dicePlus: 'One die more',
    letters: 'Letter picker', letters1: '1 letter', letters2: '2 letters', drawLetters: 'Draw',
    lettersAll: 'All letters', lettersEasy: 'No hard letters', lettersNoVowels: 'No vowels', lettersNoConsonants: 'No consonants',
    timer: 'Timer', min1: '1 min', min2: '2 min', min3: '3 min', min5: '5 min',
    start: 'Start', pause: 'Pause', reset: 'Reset',
    players: 'Players', playerName: 'Player name', add: 'Add', nextTurn: 'Next turn',
    step: 'Step:', startSession: 'Start session', endSession: 'End session',
    scoreMinus: 'Remove points', scorePlus: 'Add points', removePlayer: 'Remove player',
    noPlayers: 'No players yet', needPlayers: 'Add at least 2 players to start', startToScore: 'Start the session to score', yourTurn: 'their turn',
    entityMissing: '{entity} not found. Is the Game Night integration loaded?',
    confirmEnd: 'End the session? Everyone\'s scores go back to zero and the turn order is cleared.',
    total: 'Total:',
    podiumTitle: 'Final standings', podiumTie: 'tie', podiumNoScores: 'Nobody scored this session.', close: 'Close',
    medal1: '1st place', medal2: '2nd place', medal3: '3rd place',
    pickPlayer: 'Pick a player', pickFirst: 'Pick 1st', pickSecond: 'Pick 2nd (not the 1st)',
    picked1: '1st picked', picked2: '2nd picked', addPlayersFirst: 'Add players first.',
  },
  pt: {
    title: 'Noite de Jogos',
    dice: 'Dados', roll: 'Rolar', diceMinus: 'Menos um dado', dicePlus: 'Mais um dado',
    letters: 'Sorteador de letras', letters1: '1 letra', letters2: '2 letras', drawLetters: 'Sortear',
    lettersAll: 'Todas as letras', lettersEasy: 'Sem letras difíceis', lettersNoVowels: 'Sem vogais', lettersNoConsonants: 'Sem consoantes',
    timer: 'Timer', min1: '1 min', min2: '2 min', min3: '3 min', min5: '5 min',
    start: 'Iniciar', pause: 'Pausar', reset: 'Zerar',
    players: 'Jogadores', playerName: 'Nome do jogador', add: 'Adicionar', nextTurn: 'Próximo turno',
    step: 'Passo:', startSession: 'Iniciar sessão', endSession: 'Finalizar sessão',
    scoreMinus: 'Tirar pontos', scorePlus: 'Dar pontos', removePlayer: 'Remover jogador',
    noPlayers: 'Nenhum jogador ainda', needPlayers: 'Adicione pelo menos 2 jogadores para iniciar', startToScore: 'Inicie a sessão para pontuar', yourTurn: 'é a vez',
    entityMissing: '{entity} não encontrada. A integração Noite de Jogos está carregada?',
    confirmEnd: 'Finalizar a sessão? Os placares de todos voltam a zero e a ordem dos turnos é apagada.',
    total: 'Total:',
    podiumTitle: 'Classificação final', podiumTie: 'empate', podiumNoScores: 'Ninguém pontuou nesta sessão.', close: 'Fechar',
    medal1: '1º lugar', medal2: '2º lugar', medal3: '3º lugar',
    pickPlayer: 'Sortear jogador', pickFirst: 'Sortear 1º', pickSecond: 'Sortear 2º (sem o 1º)',
    picked1: '1º sorteado', picked2: '2º sorteado', addPlayersFirst: 'Adicione jogadores primeiro.',
  },
};

// Letter picker: the hard letters of each language, and the filters the player can choose.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const VOWELS = 'AEIOU';
const HARD_LETTERS = { en: 'JKQVXZ', pt: 'KQWXYZ' };
const LETTER_FILTERS = ['all', 'easy', 'noVowels', 'noConsonants'];

/** The letters that can be drawn for a Home Assistant language code and a filter from LETTER_FILTERS. */
const letterPool = (lang, filter) => {
  const base = String(lang || 'en').split('-')[0].toLowerCase();
  const hard = HARD_LETTERS[base] || HARD_LETTERS.en;
  const keep = {
    all: () => true,
    easy: (l) => !hard.includes(l),
    noVowels: (l) => !VOWELS.includes(l),
    noConsonants: (l) => VOWELS.includes(l),
  }[filter] || (() => true);
  return [...ALPHABET].filter(keep);
};

/** Pick the strings for a Home Assistant language code such as "pt-BR"; English is the fallback. */
const stringsFor = (lang) => STRINGS[String(lang || 'en').split('-')[0].toLowerCase()] || STRINGS.en;

class GameNightPanel extends HTMLElement {
  constructor() {
    super();
    this._root = this.attachShadow({ mode: 'open' });
    this._hass = null;
    this._lang = null;
    this._strings = STRINGS.en;
    this._narrow = false;
    this._built = false;
    this._lastShared = null;
    this._game = { players: [], order: [], turn: 0, started_at: null, podium: [] };

    // Local to this phone
    this._faces = 6;
    this._diceCount = 1;
    this._letterCount = 1;
    this._letterFilter = 'all';
    this._timerSeconds = 60;
    this._timerLeft = 60;
    this._timerHandle = null;
    this._step = 1;
    this._firstPick = null;
    this._audio = null;
    this._wakeLock = null;
    this._onVisibility = () => this._syncWakeLock();
  }

  // ── HA panel interface ────────────────────────────────────────────────────

  set hass(hass) {
    this._hass = hass;
    if (hass.language !== this._lang) {
      this._lang = hass.language;
      this._strings = stringsFor(hass.language);
      this._lastShared = null; // draw the shared parts again in the new language
      this._build();
    }
    this._menu.hass = hass;
    this._update();
  }

  set narrow(narrow) {
    this._narrow = narrow;
    if (this._menu) this._menu.narrow = narrow;
  }

  set panel(_panel) {}
  set route(_route) {}

  connectedCallback() {
    this._clockHandle = setInterval(() => this._tickClock(), 1000);
    document.addEventListener('visibilitychange', this._onVisibility);
    this._syncWakeLock();
  }

  disconnectedCallback() {
    clearInterval(this._clockHandle);
    this._stopTimer();
    document.removeEventListener('visibilitychange', this._onVisibility);
    this._releaseWakeLock();
  }

  /** Keep the screen on while a session is running (Screen Wake Lock API). */
  async _syncWakeLock() {
    const want = !!this._game.started_at && this.isConnected && document.visibilityState === 'visible';
    if (!want) return this._releaseWakeLock();
    if (this._wakeLock || !('wakeLock' in navigator)) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      this._wakeLock = lock;
      lock.addEventListener('release', () => {
        if (this._wakeLock === lock) this._wakeLock = null;
      });
    } catch (_err) {
      // Denied (e.g. low battery) or unsupported: the screen just behaves as usual.
    }
  }

  _releaseWakeLock() {
    const lock = this._wakeLock;
    this._wakeLock = null;
    if (lock) lock.release().catch(() => {});
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  _t(key, params = {}) {
    return this._strings[key].replace(/\{(\w+)\}/g, (_, k) => params[k]);
  }

  _$(id) { return this._root.getElementById(id); }

  _notify(message) {
    this.dispatchEvent(new CustomEvent('hass-notification', {
      detail: { message }, bubbles: true, composed: true,
    }));
  }

  _call(service, data = {}) {
    // Resolves true if the service worked, false (after showing the error) if not.
    return this._hass.callService(DOMAIN, service, data)
      .then(() => true)
      .catch((err) => { this._notify(err.message || String(err)); return false; });
  }

  /** Mark one button of a group as the chosen one. */
  _choose(group, button) {
    this._root.querySelectorAll(`[data-group="${group}"]`).forEach((b) => {
      b.setAttribute('appearance', b === button ? 'filled' : 'outlined');
    });
    if (group === 'step') this._$('step-custom').classList.toggle('active', !button);
  }

  // ── Build once ────────────────────────────────────────────────────────────

  _build() {
    this._built = true;
    this._root.innerHTML = `<style>${this._css()}</style>${this._html()}`;
    this._menu = this._$('menu');
    this._menu.narrow = this._narrow;
    if (!this._listening) {
      this._listening = true;
      this._root.addEventListener('click', (e) => this._onClick(e));
    }
    this._$('player-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this._addPlayer();
    });
    this._$('step-custom').addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      if (v > 0) {
        this._step = v;
        this._choose('step', null);
        this._renderPlayers();
      }
    });
    this._updateTimerDisplay();
  }

  _css() {
    return `
      :host { display: block; background: var(--lovelace-background, var(--primary-background-color)); color: var(--primary-text-color);
              min-height: 100dvh; font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, inherit)); }
      header { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 8px; box-sizing: border-box;
               height: calc(56px + env(safe-area-inset-top, 0px)); padding: env(safe-area-inset-top, 0px) 16px 0;
               border-bottom: var(--app-header-border-bottom, 1px solid var(--divider-color));
               background: var(--app-header-background-color, var(--primary-color));
               color: var(--app-header-text-color, var(--text-primary-color, #fff)); }
      header h1 { font-size: 20px; font-weight: 400; margin: 0; margin-inline-start: 12px; }
      main { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px;
             padding: 16px; max-width: 1200px; margin: 0 auto; box-sizing: border-box; }
      ha-card { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
      h2 { margin: 0; font-size: 16px; font-weight: 500; display: flex; align-items: center; gap: 8px; }
      h2 ha-icon { color: var(--primary-color); }
      .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .grow { flex: 1; }
      .muted { color: var(--secondary-text-color); }
      .empty { color: var(--secondary-text-color); font-style: italic; text-align: center; padding: 8px 0; }
      input { box-sizing: border-box; padding: 10px 12px; font: inherit; color: var(--primary-text-color);
              background: var(--card-background-color); border: 1px solid var(--divider-color);
              border-radius: 8px; min-width: 0; }
      input:focus { outline: 2px solid var(--primary-color); outline-offset: -1px; }
      /* Custom score step: styled like the outlined ha-button chips next to it (+1/+5/+10). */
      input#step-custom { width: 64px; height: 40px; padding: 0 12px; text-align: center; font-weight: 500;
                          border-radius: 999px; background: transparent; color: var(--primary-color);
                          border: 1px solid var(--primary-color); -moz-appearance: textfield; appearance: textfield; }
      input#step-custom::placeholder { color: var(--primary-color); opacity: .7; }
      input#step-custom::-webkit-outer-spin-button, input#step-custom::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
      input#step-custom:focus { outline: 2px solid var(--primary-color); outline-offset: 2px; }
      input#step-custom.active { background: var(--primary-color); color: var(--text-primary-color, #fff); }
      input#step-custom.active::placeholder { color: var(--text-primary-color, #fff); }
      input:disabled { opacity: .5; }

      .results { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-height: 48px; }
      .tile { min-width: 48px; height: 48px; display: flex; align-items: center; justify-content: center;
              font-size: 22px; font-weight: 500; border-radius: 12px; padding: 0 8px; box-sizing: border-box;
              background: var(--secondary-background-color); border: 1px solid var(--divider-color);
              animation: pop .25s ease-out backwards; }
      .tile.letter { font-size: 28px; color: var(--primary-color); }
      @keyframes pop { from { transform: scale(.5) rotate(-12deg); opacity: 0; } }
      #timer-display { font-size: 56px; font-weight: 300; text-align: center; font-variant-numeric: tabular-nums; }
      #timer-display.urgent { color: var(--warning-color, orange); }
      #timer-display.done { color: var(--error-color, red); }

      #clock { font-size: 32px; font-weight: 300; text-align: center; font-variant-numeric: tabular-nums; }
      #clock.on { color: var(--success-color, green); }
      .player { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--divider-color); }
      .player:last-child { border-bottom: 0; }
      .player .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .player .score { min-width: 40px; text-align: center; font-size: 22px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .player.now { background: var(--primary-color); color: var(--text-primary-color, #fff); font-weight: 500;
                    border-radius: 8px; padding-left: 8px; }
      .player .turn { display: block; font-size: 12px; }
      .pick { text-align: center; }
      #podium-overlay { position: fixed; inset: 0; z-index: 10; display: none; align-items: center; justify-content: center;
                        background: rgba(0, 0, 0, .5); padding: 16px; box-sizing: border-box; }
      #podium-overlay.open { display: flex; }
      #podium-dialog { background: var(--card-background-color); color: var(--primary-text-color); border-radius: 16px;
                       padding: 24px; width: 100%; max-width: 380px; display: flex; flex-direction: column; gap: 16px;
                       box-shadow: 0 8px 32px rgba(0, 0, 0, .4); animation: pop .25s ease-out backwards; }
      #podium-dialog h2 { justify-content: center; font-size: 20px; }
      .podium-row { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 12px;
                    background: var(--secondary-background-color); }
      .podium-row.r1 { border: 2px solid var(--primary-color); font-size: 20px; font-weight: 500; }
      .podium-row .medal { font-size: 28px; }
      .podium-row .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .podium-row .score { font-variant-numeric: tabular-nums; font-weight: 500; }
      .podium-row .tie { font-size: 12px; display: block; font-weight: 400; color: var(--secondary-text-color); }
      .pick .big { font-size: 22px; font-weight: 500; color: var(--primary-color); }
    `;
  }

  _html() {
    const t = (key) => this._t(key);
    const seg = (group, items, attr) => items
      .map(([value, label, on]) =>
        `<ha-button size="small" appearance="${on ? 'filled' : 'outlined'}" data-group="${group}" data-action="${group}" data-${attr}="${value}">${label}</ha-button>`)
      .join('');
    return `
      <header>
        <ha-menu-button id="menu"></ha-menu-button>
        <h1>${t('title')}</h1>
      </header>
      <main>
        <ha-card>
          <h2><ha-icon icon="mdi:dice-multiple"></ha-icon>${t('dice')}</h2>
          <div class="row">${seg('faces', [[4, 'd4'], [6, 'd6', 1], [8, 'd8'], [10, 'd10'], [12, 'd12'], [20, 'd20']], 'value')}</div>
          <div class="row">
            <ha-icon-button label="${t('diceMinus')}" data-action="dice-minus"><ha-icon icon="mdi:minus"></ha-icon></ha-icon-button>
            <span id="dice-count">1</span>
            <ha-icon-button label="${t('dicePlus')}" data-action="dice-plus"><ha-icon icon="mdi:plus"></ha-icon></ha-icon-button>
            <span class="grow"></span>
            <ha-button data-action="roll"><ha-icon slot="start" icon="mdi:dice-6"></ha-icon>${t('roll')}</ha-button>
          </div>
          <div class="results" id="dice-results"></div>
        </ha-card>

        <ha-card>
          <h2><ha-icon icon="mdi:alphabetical-variant"></ha-icon>${t('letters')}</h2>
          <div class="row">${seg('letters', [[1, t('letters1'), 1], [2, t('letters2')]], 'value')}
            <span class="grow"></span>
            <ha-button data-action="draw-letters"><ha-icon slot="start" icon="mdi:shuffle-variant"></ha-icon>${t('drawLetters')}</ha-button>
          </div>
          <div class="row">${seg('letterfilter', [['all', t('lettersAll'), 1], ['easy', t('lettersEasy')], ['noVowels', t('lettersNoVowels')], ['noConsonants', t('lettersNoConsonants')]], 'value')}</div>
          <div class="results" id="letter-results"></div>
        </ha-card>

        <ha-card>
          <h2><ha-icon icon="mdi:timer-outline"></ha-icon>${t('timer')}</h2>
          <div class="row">${seg('preset', [[30, '30s'], [60, t('min1'), 1], [120, t('min2')], [180, t('min3')], [300, t('min5')]], 'value')}</div>
          <div id="timer-display">01:00</div>
          <div class="row">
            <ha-button class="grow" data-action="timer-start"><ha-icon slot="start" icon="mdi:play"></ha-icon>${t('start')}</ha-button>
            <ha-button appearance="outlined" data-action="timer-stop"><ha-icon slot="start" icon="mdi:pause"></ha-icon>${t('pause')}</ha-button>
            <ha-button appearance="outlined" data-action="timer-reset"><ha-icon slot="start" icon="mdi:restore"></ha-icon>${t('reset')}</ha-button>
          </div>
        </ha-card>

        <ha-card>
          <h2><ha-icon icon="mdi:account-group"></ha-icon>${t('players')}</h2>
          <div id="clock">--:--:--</div>
          <ha-button id="session-btn" data-action="session"></ha-button>
          <div class="row">
            <input class="grow" id="player-input" type="text" maxlength="20" placeholder="${t('playerName')}">
            <ha-button id="add-btn" data-action="add-player"><ha-icon slot="start" icon="mdi:account-plus"></ha-icon>${t('add')}</ha-button>
          </div>
          <div id="players"></div>
          <div class="row">
            <ha-button appearance="outlined" id="next-btn" data-action="next-turn"><ha-icon slot="start" icon="mdi:skip-next"></ha-icon>${t('nextTurn')}</ha-button>
          </div>
          <div class="row">
            <span class="muted">${t('step')}</span>
            ${seg('step', [[1, '+1', 1], [5, '+5'], [10, '+10']], 'value')}
            <input id="step-custom" type="number" min="1" max="999" placeholder="…">
          </div>
        </ha-card>

        <ha-card>
          <h2><ha-icon icon="mdi:target-account"></ha-icon>${t('pickPlayer')}</h2>
          <div class="row">
            <ha-button data-action="pick-first"><ha-icon slot="start" icon="mdi:target"></ha-icon>${t('pickFirst')}</ha-button>
            <ha-button appearance="outlined" id="pick-second-btn" data-action="pick-second" style="display:none">${t('pickSecond')}</ha-button>
          </div>
          <div id="picks"></div>
        </ha-card>
      </main>
      <div id="podium-overlay" data-action="close-podium">
        <div id="podium-dialog" role="dialog" aria-modal="true" aria-labelledby="podium-title">
          <h2 id="podium-title"><ha-icon icon="mdi:trophy"></ha-icon>${t('podiumTitle')}</h2>
          <div id="podium-body"></div>
          <ha-button data-action="close-podium">${t('close')}</ha-button>
        </div>
      </div>`;
  }

  // ── Clicks ────────────────────────────────────────────────────────────────

  _onClick(e) {
    const el = e.target.closest('[data-action]');
    if (!el || el.hasAttribute('disabled')) return;
    const value = el.dataset.value;
    switch (el.dataset.action) {
      case 'faces': this._faces = +value; this._choose('faces', el); break;
      case 'dice-minus': this._diceCount = Math.max(1, this._diceCount - 1); this._$('dice-count').textContent = this._diceCount; break;
      case 'dice-plus': this._diceCount = Math.min(10, this._diceCount + 1); this._$('dice-count').textContent = this._diceCount; break;
      case 'roll': this._roll(); break;
      case 'letters': this._letterCount = +value; this._choose('letters', el); break;
      case 'letterfilter': this._letterFilter = value; this._choose('letterfilter', el); break;
      case 'draw-letters': this._drawLetters(); break;
      case 'preset':
        if (this._timerHandle) break;
        this._timerSeconds = this._timerLeft = +value;
        this._choose('preset', el);
        this._resetTimer();
        break;
      case 'timer-start': this._startTimer(); break;
      case 'timer-stop': this._stopTimer(); break;
      case 'timer-reset': this._resetTimer(); break;
      case 'step':
        this._step = +value;
        this._$('step-custom').value = '';
        this._choose('step', el);
        this._renderPlayers();
        break;
      case 'add-player': this._addPlayer(); break;
      case 'close-podium':
        // the backdrop closes the dialog too, but a click inside the dialog does not
        if (el.id === 'podium-overlay' && e.target !== el) break;
        this._$('podium-overlay').classList.remove('open');
        break;
      case 'remove-player': this._call('remove_player', { player_name: el.dataset.name }); break;
      case 'score': this._call('change_score', { player_name: el.dataset.name, delta: +el.dataset.delta }); break;
      case 'session': this._toggleSession(); break;
      case 'next-turn': this._call('next_turn'); break;
      case 'pick-first': this._pickFirst(); break;
      case 'pick-second': this._pickSecond(); break;
    }
  }

  // ── Shared state ──────────────────────────────────────────────────────────

  _update() {
    const state = this._hass.states[ENTITY];
    const usable = state && state.state !== 'unavailable' && state.state !== 'unknown';
    const next = usable ? state.attributes : null;
    const key = JSON.stringify(next);
    if (key === this._lastShared) return;
    this._lastShared = key;
    this._game = next
      ? { players: next.players || [], order: next.order || [], turn: next.turn || 0, started_at: next.started_at || null, podium: next.podium || [] }
      : { players: [], order: [], turn: 0, started_at: null, podium: [] };
    this._renderPlayers();
    this._renderSession();
    this._pruneFirstPick();
    this._syncWakeLock();
    if (!next) {
      this._$('players').innerHTML = `<p class="empty">${esc(this._t('entityMissing', { entity: ENTITY }))}</p>`;
    }
  }

  _renderPlayers() {
    const { players, order, turn, started_at: running } = this._game;
    const list = this._$('players');
    if (!players.length) {
      list.innerHTML = `<p class="empty">${this._t('noPlayers')}</p>`;
      return;
    }
    // During a session the list is shown in turn order.
    const drawn = running && order.length > 0;
    const rows = drawn ? order.map((n) => players.find((p) => p.name === n)).filter(Boolean) : players;
    // Scores can only change while a session is running.
    const scoreOff = running ? '' : `disabled title="${esc(this._t('startToScore'))}"`;
    list.innerHTML = rows.map((p, i) => `
      <div class="player${drawn && i === turn ? ' now' : ''}">
        ${drawn ? `<span>${i + 1}.</span>` : ''}
        <span class="name" title="${esc(p.name)}">${esc(p.name)}${drawn && i === turn ? `<span class="turn">${this._t('yourTurn')}</span>` : ''}</span>
        <ha-icon-button label="${this._t('scoreMinus')}" ${scoreOff} data-action="score" data-name="${esc(p.name)}" data-delta="-${this._step}"><ha-icon icon="mdi:minus"></ha-icon></ha-icon-button>
        <span class="score">${p.score}</span>
        <ha-icon-button label="${this._t('scorePlus')}" ${scoreOff} data-action="score" data-name="${esc(p.name)}" data-delta="${this._step}"><ha-icon icon="mdi:plus"></ha-icon></ha-icon-button>
        ${running ? '' : `<ha-icon-button label="${this._t('removePlayer')}" data-action="remove-player" data-name="${esc(p.name)}"><ha-icon icon="mdi:close"></ha-icon></ha-icon-button>`}
      </div>`).join('');
  }

  _renderSession() {
    const running = !!this._game.started_at;
    const btn = this._$('session-btn');
    btn.textContent = this._t(running ? 'endSession' : 'startSession');
    btn.setAttribute('variant', running ? 'danger' : 'success');
    // A session needs at least 2 players.
    const tooFew = !running && this._game.players.length < 2;
    btn.toggleAttribute('disabled', tooFew);
    btn.title = tooFew ? this._t('needPlayers') : '';
    this._$('player-input').disabled = running;
    this._$('add-btn').toggleAttribute('disabled', running);
    this._$('next-btn').toggleAttribute('disabled', !running || !this._game.order.length);
    this._tickClock();
  }

  _tickClock() {
    if (!this._built) return;
    const el = this._$('clock');
    const started = this._game.started_at ? Date.parse(this._game.started_at) : NaN;
    if (Number.isNaN(started)) {
      el.textContent = '--:--:--';
      el.classList.remove('on');
      return;
    }
    el.textContent = clock(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    el.classList.add('on');
  }

  _addPlayer() {
    const input = this._$('player-input');
    const name = input.value.trim();
    if (!name) return;
    input.value = '';
    this._call('add_player', { player_name: name });
  }

  _toggleSession() {
    if (!this._game.started_at) {
      this._call('start_session');
    } else if (confirm(this._t('confirmEnd'))) {
      // Ending zeroes the scores, so read the podium from the state before the call.
      const podium = this._game.podium;
      this._call('end_session').then((ok) => { if (ok) this._showPodium(podium); });
    }
  }

  /** Popup with the final top 3 (ties share a rank; the server computes the podium). */
  _showPodium(podium) {
    const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
    const tied = (r) => podium.filter((p) => p.rank === r).length > 1;
    this._$('podium-body').innerHTML = podium.length
      ? `<div style="display:flex;flex-direction:column;gap:8px">${podium.map((p) => `
          <div class="podium-row r${p.rank}">
            <span class="medal" title="${esc(this._t('medal' + p.rank))}">${medals[p.rank]}</span>
            <span class="name" title="${esc(p.name)}">${esc(p.name)}${tied(p.rank) ? `<span class="tie">${this._t('podiumTie')}</span>` : ''}</span>
            <span class="score">${p.score}</span>
          </div>`).join('')}</div>`
      : `<p class="empty">${this._t('podiumNoScores')}</p>`;
    this._$('podium-overlay').classList.add('open');
  }

  // ── Dice, letters ─────────────────────────────────────────────────────────

  _roll() {
    const rolls = Array.from({ length: this._diceCount }, () => rand(this._faces) + 1);
    const total = rolls.reduce((a, b) => a + b, 0);
    this._$('dice-results').innerHTML = rolls
      .map((r, i) => `<div class="tile" style="animation-delay:${i * 0.06}s">${r}</div>`).join('')
      + (rolls.length > 1 ? `<span class="muted">${this._t('total')} <strong>${total}</strong></span>` : '');
  }

  _drawLetters() {
    const alphabet = letterPool(this._lang, this._letterFilter);
    this._$('letter-results').innerHTML = Array.from({ length: this._letterCount }, (_, i) =>
      `<div class="tile letter" style="animation-delay:${i * 0.1}s">${alphabet[rand(alphabet.length)]}</div>`).join('');
  }

  // ── Timer ─────────────────────────────────────────────────────────────────

  _startTimer() {
    if (this._timerHandle) return;
    if (this._timerLeft <= 0) this._timerLeft = this._timerSeconds;
    this._$('timer-display').classList.remove('done');
    // Count against the clock, not the ticks: a locked screen throttles the ticks.
    const end = Date.now() + this._timerLeft * 1000;
    this._timerHandle = setInterval(() => {
      this._timerLeft = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      this._updateTimerDisplay();
      if (this._timerLeft <= 0) {
        this._stopTimer();
        this._$('timer-display').classList.add('done');
        this._beep();
      }
    }, 250);
    this._updateTimerDisplay();
  }

  _stopTimer() {
    clearInterval(this._timerHandle);
    this._timerHandle = null;
    if (!this._built) return;
    this._$('timer-display').classList.remove('urgent');
    this._updateTimerButtons();
  }

  _resetTimer() {
    this._stopTimer();
    this._timerLeft = this._timerSeconds;
    this._$('timer-display').classList.remove('done');
    this._updateTimerDisplay();
  }

  _updateTimerDisplay() {
    const el = this._$('timer-display');
    el.textContent = `${pad(Math.floor(this._timerLeft / 60))}:${pad(this._timerLeft % 60)}`;
    el.classList.toggle('urgent', !!this._timerHandle && this._timerLeft <= 10);
    this._updateTimerButtons();
  }

  /** Only the buttons that would do something are enabled. */
  _updateTimerButtons() {
    const running = !!this._timerHandle;
    const disable = (selector, off) => this._root.querySelectorAll(selector).forEach((b) => b.toggleAttribute('disabled', off));
    disable('[data-action="preset"], [data-action="timer-start"]', running);
    disable('[data-action="timer-stop"]', !running);
    disable('[data-action="timer-reset"]', !running && this._timerLeft === this._timerSeconds);
  }

  _beep() {
    try {
      this._audio = this._audio || new (window.AudioContext || window.webkitAudioContext)();
      const now = this._audio.currentTime;
      [0, 0.32, 0.64].forEach((offset, i) => {
        const osc = this._audio.createOscillator();
        const gain = this._audio.createGain();
        osc.connect(gain);
        gain.connect(this._audio.destination);
        osc.frequency.value = 660 + i * 110;
        gain.gain.setValueAtTime(0.35, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.28);
        osc.start(now + offset);
        osc.stop(now + offset + 0.3);
      });
    } catch (_) { /* no sound is not an error */ }
  }

  // ── Pick a player (local) ─────────────────────────────────────────────────

  _pickFirst() {
    const { players } = this._game;
    if (!players.length) { this._notify(this._t('addPlayersFirst')); return; }
    this._firstPick = players[rand(players.length)].name;
    this._$('picks').innerHTML = `<div class="pick"><div class="muted">${this._t('picked1')}</div><div class="big">${esc(this._firstPick)}</div></div>`;
    this._$('pick-second-btn').style.display = players.length > 1 ? '' : 'none';
  }

  _pickSecond() {
    const pool = this._game.players.filter((p) => p.name !== this._firstPick);
    if (!pool.length) return;
    const second = pool[rand(pool.length)].name;
    this._$('picks').innerHTML = `
      <div class="pick"><div class="muted">${this._t('picked1')}</div><div class="big">${esc(this._firstPick)}</div></div>
      <div class="pick"><div class="muted">${this._t('picked2')}</div><div class="big">${esc(second)}</div></div>`;
  }

  /** The first pick may have been removed from the game on another phone. */
  _pruneFirstPick() {
    if (this._firstPick && !this._game.players.some((p) => p.name === this._firstPick)) {
      this._firstPick = null;
      this._$('picks').innerHTML = '';
      this._$('pick-second-btn').style.display = 'none';
    }
  }
}

customElements.define('game-night-panel', GameNightPanel);
