/**
 * game-night-panel.js — Etapa 3 (rev 2)
 *
 * Layout: ferramentas à esquerda | placar fixo à direita
 * Inclui: sugestões de jogadores, timer de sessão, seção admin
 */

class GameNightPanel extends HTMLElement {

  // ─── Lifecycle ─────────────────────────────────────────────────────────────

  constructor() {
    super();
    this._hass        = null;
    this._shadow      = this.attachShadow({ mode: 'open' });
    this._initialised = false;

    // Tools state
    this._diceType       = 6;
    this._diceCount      = 1;
    this._letterCount    = 1;
    this._timerSeconds   = 60;
    this._timerRemaining = 60;
    this._timerInterval  = null;
    this._timerRunning   = false;
    this._audioCtx       = null;

    // Scoreboard state
    this._players      = [];   // [{ name, score }]
    this._scoreStep    = 1;
    this._firstPick    = null;

    // Session state
    this._sessionActive  = false;
    this._sessionElapsed = 0;
    this._sessionInterval= null;

    // Known players from HA
    this._knownPlayers = [];   // string[]
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._initialised) {
      this._initialised = true;
      this._render();
      this._bindAll();
    }
    this._syncKnownPlayers();
  }

  connectedCallback() {}

  // ─── Helpers ───────────────────────────────────────────────────────────────

  _qs(id)  { return this._shadow.getElementById(id); }
  _qsa(sel){ return [...this._shadow.querySelectorAll(sel)]; }

  _isAdmin() { return this._hass?.user?.is_admin === true; }

  _callService(domain, service, data = {}) {
    if (!this._hass) return;
    this._hass.callService(domain, service, data).catch(err =>
      console.warn(`[Game Night] ${domain}.${service} failed:`, err)
    );
  }

  // ─── HA entity sync ────────────────────────────────────────────────────────

  _syncKnownPlayers() {
    if (!this._hass?.states) return;

    this._knownPlayers = Object.entries(this._hass.states)
      .filter(([id]) => id.startsWith('sensor.game_night_'))
      .map(([id, state]) => {
        // friendly_name = "Game Night · Alice" → extract "Alice"
        const fn = state.attributes?.friendly_name || '';
        const match = fn.match(/·\s*(.+)$/);
        if (match) return match[1].trim();
        // fallback: sensor.game_night_alice_smith → "Alice Smith"
        return id.replace('sensor.game_night_', '')
                 .replace(/_/g, ' ')
                 .replace(/\b\w/g, c => c.toUpperCase());
      });

    if (this._initialised) {
      this._renderSuggestions();
      if (this._isAdmin()) this._renderAdminList();
    }
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  _render() {
    this._shadow.innerHTML = `<style>${this._css()}</style>${this._html()}`;
  }

  _css() { return `
    @import url('https://fonts.googleapis.com/css2?family=Fredoka+One&family=DM+Sans:wght@400;500;600&display=swap');

    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    :host {
      display: flex; flex-direction: column; height: 100%; overflow: hidden;
      font-family: 'DM Sans', var(--primary-font-family, sans-serif);
      background: var(--primary-background-color, #0f0f13);
      color: var(--primary-text-color, #f0f0f0);
    }

    /* ── Header ── */
    .panel-header {
      display: flex; align-items: center; gap: 14px; flex-shrink: 0;
      padding: 18px 24px 14px;
      border-bottom: 1px solid var(--divider-color, rgba(255,255,255,0.07));
      background: var(--primary-background-color, #0f0f13);
      z-index: 10;
    }
    .panel-title {
      font-family: 'Fredoka One', sans-serif; font-size: 1.5rem; letter-spacing: 1px;
      background: linear-gradient(90deg, #FF6B2B, #FFD166);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;
    }
    .panel-badge {
      font-size: 0.7rem; padding: 3px 10px; border-radius: 20px;
      border: 1px solid rgba(255,107,43,0.4); color: #FF6B2B; margin-left: auto;
    }

    /* ── Two-panel layout ── */
    .panel-layout {
      display: grid; grid-template-columns: 1fr 370px;
      flex: 1; overflow: hidden; min-height: 0;
    }

    .tools-section {
      overflow-y: auto; padding: 20px 16px 28px 22px;
    }
    .tools-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 16px;
    }

    .scoreboard-panel {
      overflow-y: auto;
      border-left: 1px solid var(--divider-color, rgba(255,255,255,0.07));
      background: var(--card-background-color, #18181f);
      padding: 0 0 28px;
      display: flex; flex-direction: column; gap: 0;
    }

    /* ── Section separators in scoreboard ── */
    .sb-section {
      padding: 16px 20px;
      border-bottom: 1px solid var(--divider-color, rgba(255,255,255,0.06));
    }
    .sb-section:last-child { border-bottom: none; }

    .section-title {
      font-size: 0.72rem; font-weight: 600; text-transform: uppercase;
      letter-spacing: 1.5px; color: var(--secondary-text-color, #888);
      margin-bottom: 12px; display: flex; align-items: center; gap: 7px;
    }

    /* ── Cards (tools) ── */
    .tool-card {
      background: var(--card-background-color, #18181f); border-radius: 18px; padding: 20px;
      border: 1px solid var(--divider-color, rgba(255,255,255,0.07));
      display: flex; flex-direction: column; gap: 13px;
    }
    .card-title {
      font-size: 0.72rem; font-weight: 600; text-transform: uppercase;
      letter-spacing: 1.5px; color: var(--secondary-text-color, #888);
      display: flex; align-items: center; gap: 7px;
    }

    /* ── Buttons ── */
    .btn-primary {
      width: 100%; padding: 12px;
      background: linear-gradient(135deg, #FF6B2B, #FF9F43);
      color: #fff; border: none; border-radius: 12px;
      font-size: 0.92rem; font-weight: 600; font-family: 'DM Sans', sans-serif;
      cursor: pointer; transition: opacity .15s, transform .1s;
      box-shadow: 0 4px 14px rgba(255,107,43,0.22); letter-spacing: 0.2px;
    }
    .btn-primary:hover  { opacity: 0.88; }
    .btn-primary:active { transform: scale(0.97); }

    .btn-ghost {
      width: 100%; padding: 10px; background: transparent;
      color: var(--secondary-text-color, #999);
      border: 1px solid var(--divider-color, rgba(255,255,255,0.12)); border-radius: 12px;
      font-size: 0.88rem; font-family: 'DM Sans', sans-serif;
      cursor: pointer; transition: background .15s, color .15s;
    }
    .btn-ghost:hover { background: rgba(255,255,255,0.06); color: var(--primary-text-color, #f0f0f0); }

    .btn-danger {
      width: 100%; padding: 10px; background: transparent; color: #ff5252;
      border: 1px solid rgba(255,82,82,0.35); border-radius: 12px;
      font-size: 0.88rem; font-family: 'DM Sans', sans-serif;
      cursor: pointer; transition: background .15s;
    }
    .btn-danger:hover { background: rgba(255,82,82,0.1); }

    .btn-session-start {
      width: 100%; padding: 13px;
      background: linear-gradient(135deg, #1db954, #1ed760);
      color: #fff; border: none; border-radius: 12px;
      font-size: 0.95rem; font-weight: 700; font-family: 'DM Sans', sans-serif;
      cursor: pointer; transition: opacity .15s, transform .1s;
      box-shadow: 0 4px 14px rgba(29,185,84,0.3); letter-spacing: 0.2px;
    }
    .btn-session-start:hover  { opacity: 0.88; }
    .btn-session-start:active { transform: scale(0.97); }

    .btn-session-end {
      width: 100%; padding: 13px;
      background: linear-gradient(135deg, #ff5252, #ff7043);
      color: #fff; border: none; border-radius: 12px;
      font-size: 0.95rem; font-weight: 700; font-family: 'DM Sans', sans-serif;
      cursor: pointer; transition: opacity .15s, transform .1s;
      box-shadow: 0 4px 14px rgba(255,82,82,0.3);
    }
    .btn-session-end:hover  { opacity: 0.88; }
    .btn-session-end:active { transform: scale(0.97); }

    .btn-icon {
      width: 34px; height: 34px; flex-shrink: 0;
      background: var(--secondary-background-color, #26262f);
      border: 1px solid var(--divider-color, rgba(255,255,255,0.08));
      color: var(--primary-text-color, #f0f0f0); border-radius: 9px;
      font-size: 1rem; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      transition: background .15s; font-family: 'DM Sans', sans-serif;
    }
    .btn-icon:hover { background: rgba(255,255,255,0.12); }
    .btn-icon:disabled { opacity: 0.35; cursor: not-allowed; }

    .btn-sm-danger {
      background: none; border: none; color: var(--secondary-text-color, #666);
      cursor: pointer; padding: 3px 7px; border-radius: 6px;
      font-size: 0.85rem; transition: color .15s;
    }
    .btn-sm-danger:hover { color: #ff5252; }

    /* Segmented controls */
    .seg-group { display: flex; gap: 6px; flex-wrap: wrap; }
    .seg-btn {
      padding: 6px 13px;
      background: var(--secondary-background-color, #26262f);
      border: 1px solid var(--divider-color, rgba(255,255,255,0.08));
      color: var(--secondary-text-color, #999); border-radius: 9px;
      font-size: 0.8rem; font-weight: 500; font-family: 'DM Sans', sans-serif;
      cursor: pointer; transition: all .15s; white-space: nowrap;
    }
    .seg-btn.active {
      background: rgba(255,107,43,0.18); border-color: rgba(255,107,43,0.5);
      color: #FF6B2B; font-weight: 600;
    }

    /* Inputs */
    .text-input {
      flex: 1; padding: 8px 12px;
      background: var(--secondary-background-color, #26262f);
      border: 1px solid var(--divider-color, rgba(255,255,255,0.08));
      border-radius: 10px; color: var(--primary-text-color, #f0f0f0);
      font-size: 0.88rem; font-family: 'DM Sans', sans-serif;
      outline: none; transition: border-color .15s;
    }
    .text-input:focus { border-color: rgba(255,107,43,0.5); }
    .text-input::placeholder { color: var(--secondary-text-color, #666); }
    .text-input:disabled { opacity: 0.4; cursor: not-allowed; }

    .num-input {
      width: 64px; padding: 6px 8px;
      background: var(--secondary-background-color, #26262f);
      border: 1px solid var(--divider-color, rgba(255,255,255,0.08));
      border-radius: 9px; color: var(--primary-text-color, #f0f0f0);
      font-size: 0.83rem; font-family: 'DM Sans', sans-serif; text-align: center; outline: none;
    }

    .empty-msg { text-align: center; color: var(--secondary-text-color, #666); font-size: 0.83rem; padding: 14px 0; font-style: italic; }

    /* ── Session header ── */
    .session-area {
      padding: 18px 20px 16px;
      background: var(--secondary-background-color, #1e1e26);
      border-bottom: 1px solid var(--divider-color, rgba(255,255,255,0.07));
    }
    .session-elapsed {
      font-family: 'Fredoka One', sans-serif; font-size: 2.6rem;
      letter-spacing: 3px; text-align: center; line-height: 1;
      color: var(--secondary-text-color, #777);
      margin-bottom: 4px; transition: color .4s;
    }
    .session-elapsed.active { color: #1db954; }
    .session-label {
      text-align: center; font-size: 0.72rem; text-transform: uppercase;
      letter-spacing: 1px; color: var(--secondary-text-color, #666);
      margin-bottom: 12px;
    }

    /* ── Suggestions ── */
    #suggestions {
      display: flex; flex-wrap: wrap; gap: 6px;
    }
    .suggestion-chip {
      padding: 5px 12px; font-size: 0.8rem; font-family: 'DM Sans', sans-serif;
      background: rgba(255,209,102,0.1); border: 1px solid rgba(255,209,102,0.3);
      color: #FFD166; border-radius: 20px; cursor: pointer; transition: all .15s;
      white-space: nowrap;
    }
    .suggestion-chip:hover { background: rgba(255,209,102,0.2); }

    /* ── Player rows ── */
    .add-row { display: flex; gap: 8px; align-items: center; }
    #scoreboard-list { display: flex; flex-direction: column; gap: 6px; }

    .player-row {
      display: flex; align-items: center; gap: 7px; padding: 9px 11px;
      background: var(--secondary-background-color, #26262f);
      border-radius: 11px; border: 1px solid var(--divider-color, rgba(255,255,255,0.06));
      animation: rowIn .2s ease-out both;
    }
    @keyframes rowIn { from { opacity:0; transform:translateY(6px); } to { opacity:1; transform:translateY(0); } }
    .player-name { flex: 1; font-weight: 500; font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .player-score { font-family: 'Fredoka One', sans-serif; font-size: 1.2rem; color: #FFD166; min-width: 38px; text-align: center; }

    .step-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; padding-top: 4px; }
    .step-label { font-size: 0.75rem; color: var(--secondary-text-color, #888); white-space: nowrap; }

    /* ── Order list ── */
    .order-list { list-style: none; display: flex; flex-direction: column; gap: 6px; }
    .order-item {
      display: flex; align-items: center; gap: 10px; padding: 9px 12px;
      background: var(--secondary-background-color, #26262f); border-radius: 11px;
      font-size: 0.9rem; animation: rowIn .22s ease-out both;
    }
    .order-num { font-family: 'Fredoka One', sans-serif; font-size: 0.95rem; color: #FF6B2B; min-width: 20px; }

    /* ── Pick display ── */
    .pick-display { text-align: center; padding: 8px 0 2px; }
    .pick-label { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 1px; color: var(--secondary-text-color, #888); margin-bottom: 4px; }
    .pick-name { font-family: 'Fredoka One', sans-serif; font-size: 1.6rem; color: #FFD166; animation: popIn .3s cubic-bezier(0.34,1.56,0.64,1) both; }
    @keyframes popIn { from { transform:scale(0.4); opacity:0; } to { transform:scale(1); opacity:1; } }

    /* ── Admin section ── */
    .admin-player {
      display: flex; align-items: center; gap: 8px; padding: 7px 0;
      border-bottom: 1px solid var(--divider-color, rgba(255,255,255,0.05));
      font-size: 0.88rem;
    }
    .admin-player:last-child { border-bottom: none; }
    .admin-player-name { flex: 1; color: var(--secondary-text-color, #aaa); }
    .admin-badge {
      font-size: 0.65rem; padding: 2px 7px; border-radius: 10px;
      background: rgba(255,82,82,0.15); color: #ff5252; letter-spacing: 0.5px;
    }

    /* ─────────── TOOL-SPECIFIC ─────────── */

    /* Dados */
    .dice-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .dice-counter { display: flex; align-items: center; gap: 10px; }
    .dice-counter-val { font-family: 'Fredoka One', sans-serif; font-size: 1.3rem; min-width: 24px; text-align: center; color: #FF6B2B; }

    #dice-results { display: flex; flex-wrap: wrap; gap: 9px; justify-content: center; }
    .die-face {
      width: 52px; height: 52px;
      background: var(--secondary-background-color, #26262f);
      border: 2px solid #FF6B2B; border-radius: 13px;
      display: flex; align-items: center; justify-content: center;
      font-family: 'Fredoka One', sans-serif; font-size: 1.4rem; color: #FFD166;
      animation: dieIn .3s cubic-bezier(0.34,1.56,0.64,1) both;
      box-shadow: 0 0 10px rgba(255,107,43,0.18);
    }
    @keyframes dieIn { from { transform:rotate(-20deg) scale(.5); opacity:0; } to { transform:rotate(0) scale(1); opacity:1; } }
    .dice-total { width:100%; text-align:center; font-size:0.8rem; color:var(--secondary-text-color,#888); margin-top:2px; }
    .dice-total strong { color:#FFD166; font-size:.95rem; }

    /* Letras */
    #letter-results { display:flex; gap:16px; justify-content:center; align-items:center; }
    .letter-tile {
      width:76px; height:76px;
      background: var(--secondary-background-color, #26262f);
      border: 2px solid #FFD166; border-radius: 18px;
      display:flex; align-items:center; justify-content:center;
      font-family:'Fredoka One',sans-serif; font-size:2.6rem; color:#FFD166;
      text-transform:uppercase;
      animation: popIn .32s cubic-bezier(0.34,1.56,0.64,1) both;
      box-shadow: 0 0 16px rgba(255,209,102,0.18);
    }

    /* Timer */
    #timer-display {
      font-family:'Fredoka One',sans-serif; font-size:3.8rem;
      text-align:center; letter-spacing:3px;
      color: var(--primary-text-color,#f0f0f0); transition:color .4s; line-height:1; padding:4px 0;
    }
    #timer-display.urgent { color:#FF6B2B; }
    #timer-display.done   { color:#ff5252; animation:timerFlash .5s step-end infinite; }
    @keyframes timerFlash { 50% { opacity:0; } }
    .timer-btns { display:flex; gap:8px; }
    .timer-btns > * { flex:1; padding:10px; }

    /* Mobile */
    @media (max-width: 768px) {
      .panel-layout { grid-template-columns: 1fr; overflow: visible; }
      :host { overflow-y: auto; }
      .scoreboard-panel { border-left: none; border-top: 1px solid var(--divider-color, rgba(255,255,255,0.07)); }
    }
  `; }

  _html() { return `
    <div class="panel-header">
      <span style="font-size:1.7rem">🎲</span>
      <span class="panel-title">Game Night</span>
      <span class="panel-badge">v1.0</span>
    </div>

    <div class="panel-layout">

      <!-- ═══ TOOLS (left) ═══ -->
      <section class="tools-section">
        <div class="tools-grid">

          <!-- Dados -->
          <div class="tool-card">
            <div class="card-title">🎲 Rolador de Dados</div>
            <div class="dice-row">
              <div class="seg-group" id="dice-type-group">
                <button class="seg-btn" data-faces="4">d4</button>
                <button class="seg-btn active" data-faces="6">d6</button>
                <button class="seg-btn" data-faces="8">d8</button>
                <button class="seg-btn" data-faces="10">d10</button>
                <button class="seg-btn" data-faces="12">d12</button>
                <button class="seg-btn" data-faces="20">d20</button>
              </div>
              <div class="dice-counter">
                <button class="btn-icon" id="dice-minus">−</button>
                <span class="dice-counter-val" id="dice-count-label">1</span>
                <button class="btn-icon" id="dice-plus">+</button>
              </div>
            </div>
            <button class="btn-primary" id="roll-btn">🎲 Rolar</button>
            <div id="dice-results"></div>
          </div>

          <!-- Letras -->
          <div class="tool-card">
            <div class="card-title">🔤 Sorteador de Letras</div>
            <div class="seg-group">
              <button class="seg-btn active" id="letter-1-btn">1 letra</button>
              <button class="seg-btn" id="letter-2-btn">2 letras</button>
            </div>
            <button class="btn-primary" id="letter-btn">🔤 Sortear</button>
            <div id="letter-results"></div>
          </div>

          <!-- Timer -->
          <div class="tool-card">
            <div class="card-title">⏱️ Timer</div>
            <div class="seg-group" id="timer-presets">
              <button class="seg-btn timer-preset" data-seconds="30">30s</button>
              <button class="seg-btn timer-preset active" data-seconds="60">1 min</button>
              <button class="seg-btn timer-preset" data-seconds="120">2 min</button>
              <button class="seg-btn timer-preset" data-seconds="180">3 min</button>
              <button class="seg-btn timer-preset" data-seconds="300">5 min</button>
            </div>
            <div id="timer-display">01:00</div>
            <div class="timer-btns">
              <button class="btn-primary" id="timer-start">▶ Iniciar</button>
              <button class="btn-ghost"   id="timer-stop">⏹ Parar</button>
              <button class="btn-ghost"   id="timer-reset">↺ Reset</button>
            </div>
          </div>

        </div>
      </section>

      <!-- ═══ SCOREBOARD PANEL (right) ═══ -->
      <aside class="scoreboard-panel">

        <!-- Session area -->
        <div class="session-area">
          <div class="session-elapsed" id="session-elapsed">--:--:--</div>
          <div class="session-label"  id="session-label">Sessão não iniciada</div>
          <button class="btn-session-start" id="session-btn">🟢 Iniciar Sessão</button>
        </div>

        <!-- Players -->
        <div class="sb-section">
          <div class="section-title">👥 Jogadores</div>

          <div id="add-player-section">
            <div class="add-row" style="margin-bottom:8px">
              <input class="text-input" type="text" id="player-input" placeholder="Nome do jogador" maxlength="20">
              <button class="btn-icon" id="add-player-btn" style="width:auto;padding:0 12px;font-size:0.82rem">+ Add</button>
            </div>
            <div id="suggestions"></div>
          </div>

          <div id="scoreboard-list" style="margin-top:10px">
            <p class="empty-msg">Nenhum jogador ainda</p>
          </div>

          <div class="step-row" style="margin-top:10px">
            <span class="step-label">Passo:</span>
            <div class="seg-group" id="step-group">
              <button class="seg-btn active" data-step="1">+1</button>
              <button class="seg-btn" data-step="5">+5</button>
              <button class="seg-btn" data-step="10">+10</button>
            </div>
            <input class="num-input" type="number" id="step-custom" placeholder="…" min="1" max="999">
          </div>
        </div>

        <!-- Turn Order -->
        <div class="sb-section">
          <div class="section-title">🔀 Ordem dos Turnos</div>
          <button class="btn-primary" id="shuffle-btn" style="margin-bottom:10px">🔀 Embaralhar</button>
          <div id="turns-result"></div>
        </div>

        <!-- Pick Player -->
        <div class="sb-section">
          <div class="section-title">🎯 Sortear Jogador</div>
          <button class="btn-primary" id="pick-first-btn" style="margin-bottom:4px">🎯 Sortear 1º</button>
          <div id="pick-first-result"></div>
          <button class="btn-ghost" id="pick-second-btn" style="display:none;margin-top:8px">🎯 Sortear 2º (excl. 1º)</button>
          <div id="pick-second-result"></div>
        </div>

        <!-- Admin -->
        <div class="sb-section" id="admin-section" style="display:none">
          <div class="section-title">⚙️ Administrador</div>
          <div id="admin-player-list">
            <p class="empty-msg">Nenhum jogador cadastrado</p>
          </div>
        </div>

      </aside>
    </div>
  `; }

  // ─── Bind all events ───────────────────────────────────────────────────────

  _bindAll() {
    // Dados
    this._qsa('#dice-type-group .seg-btn').forEach(btn => btn.addEventListener('click', () => {
      this._qsa('#dice-type-group .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      this._diceType = +btn.dataset.faces;
    }));
    this._qs('dice-minus').addEventListener('click', () => {
      if (this._diceCount > 1) { this._diceCount--; this._qs('dice-count-label').textContent = this._diceCount; }
    });
    this._qs('dice-plus').addEventListener('click', () => {
      if (this._diceCount < 10) { this._diceCount++; this._qs('dice-count-label').textContent = this._diceCount; }
    });
    this._qs('roll-btn').addEventListener('click', () => this._rollDice());

    // Letras
    this._qs('letter-1-btn').addEventListener('click', () => {
      this._letterCount = 1;
      this._qs('letter-1-btn').classList.add('active'); this._qs('letter-2-btn').classList.remove('active');
    });
    this._qs('letter-2-btn').addEventListener('click', () => {
      this._letterCount = 2;
      this._qs('letter-2-btn').classList.add('active'); this._qs('letter-1-btn').classList.remove('active');
    });
    this._qs('letter-btn').addEventListener('click', () => this._randomLetters());

    // Timer
    this._qsa('.timer-preset').forEach(btn => btn.addEventListener('click', () => {
      if (this._timerRunning) return;
      this._qsa('.timer-preset').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      this._timerSeconds = this._timerRemaining = +btn.dataset.seconds;
      this._updateTimerDisplay();
      this._qs('timer-display').classList.remove('done','urgent');
    }));
    this._qs('timer-start').addEventListener('click', () => this._startTimer());
    this._qs('timer-stop').addEventListener('click', () => this._stopTimer());
    this._qs('timer-reset').addEventListener('click', () => this._resetTimer());

    // Session
    this._qs('session-btn').addEventListener('click', () => {
      this._sessionActive ? this._endSession() : this._startSession();
    });

    // Players
    this._qs('add-player-btn').addEventListener('click', () => {
      const input = this._qs('player-input');
      const name  = input.value.trim();
      if (name) { this._addPlayer(name); input.value = ''; this._renderSuggestions(); }
    });
    this._qs('player-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') this._qs('add-player-btn').click();
    });

    // Score step
    this._qsa('#step-group .seg-btn').forEach(btn => btn.addEventListener('click', () => {
      this._qsa('#step-group .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      this._scoreStep = +btn.dataset.step;
      this._qs('step-custom').value = '';
      this._renderScoreboard();
    }));
    this._qs('step-custom').addEventListener('input', e => {
      const v = parseInt(e.target.value, 10);
      if (v > 0) {
        this._scoreStep = v;
        this._qsa('#step-group .seg-btn').forEach(b => b.classList.remove('active'));
        this._renderScoreboard();
      }
    });

    // Turns & Pick
    this._qs('shuffle-btn').addEventListener('click', () => this._shuffleTurns());
    this._qs('pick-first-btn').addEventListener('click', () => this._pickFirst());
    this._qs('pick-second-btn').addEventListener('click', () => this._pickSecond());
  }

  // ─── Tools: Dados ─────────────────────────────────────────────────────────

  _rollDice() {
    const rolls = Array.from({ length: this._diceCount }, () => Math.floor(Math.random() * this._diceType) + 1);
    const total  = rolls.reduce((a, b) => a + b, 0);
    const el     = this._qs('dice-results');
    el.innerHTML = rolls.map((r, i) => `<div class="die-face" style="animation-delay:${i*0.06}s">${r}</div>`).join('');
    if (this._diceCount > 1) el.innerHTML += `<div class="dice-total">Total: <strong>${total}</strong></div>`;
  }

  // ─── Tools: Letras ────────────────────────────────────────────────────────

  _randomLetters() {
    const alpha   = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const letters = Array.from({ length: this._letterCount }, () => alpha[Math.floor(Math.random() * alpha.length)]);
    this._qs('letter-results').innerHTML = letters.map((l, i) =>
      `<div class="letter-tile" style="animation-delay:${i*0.1}s">${l}</div>`
    ).join('');
  }

  // ─── Tools: Timer ─────────────────────────────────────────────────────────

  _startTimer() {
    if (this._timerRunning) return;
    if (this._timerRemaining <= 0) this._timerRemaining = this._timerSeconds;
    this._qs('timer-display').classList.remove('done');
    this._timerRunning = true;
    this._timerInterval = setInterval(() => {
      this._timerRemaining--;
      this._updateTimerDisplay();
      if (this._timerRemaining <= 10) this._qs('timer-display').classList.add('urgent');
      if (this._timerRemaining <= 0)  { this._stopTimer(); this._timerDone(); }
    }, 1000);
  }
  _stopTimer() {
    clearInterval(this._timerInterval); this._timerInterval = null; this._timerRunning = false;
    this._qs('timer-display').classList.remove('urgent');
  }
  _resetTimer() {
    this._stopTimer(); this._timerRemaining = this._timerSeconds;
    this._updateTimerDisplay(); this._qs('timer-display').classList.remove('done');
  }
  _updateTimerDisplay() {
    const m = Math.floor(this._timerRemaining/60).toString().padStart(2,'0');
    const s = (this._timerRemaining%60).toString().padStart(2,'0');
    this._qs('timer-display').textContent = `${m}:${s}`;
  }
  _timerDone() {
    const d = this._qs('timer-display'); d.classList.add('done'); d.textContent='00:00'; this._beep();
  }
  _beep() {
    try {
      if (!this._audioCtx) this._audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = this._audioCtx; const now = ctx.currentTime;
      [0, 0.32, 0.64].forEach((off, i) => {
        const osc = ctx.createOscillator(); const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.frequency.value = 660 + i*110; osc.type = 'sine';
        gain.gain.setValueAtTime(0.35, now+off);
        gain.gain.exponentialRampToValueAtTime(0.001, now+off+0.28);
        osc.start(now+off); osc.stop(now+off+0.3);
      });
    } catch(_) {}
  }

  // ─── Session ───────────────────────────────────────────────────────────────

  _startSession() {
    if (this._players.length === 0) {
      alert('Adicione pelo menos um jogador antes de iniciar a sessão.');
      return;
    }

    // Register all players in HA session
    this._players.forEach(p => this._callService('game_night', 'add_player', { player_name: p.name }));

    this._sessionActive  = true;
    this._sessionElapsed = 0;
    this._sessionInterval = setInterval(() => {
      this._sessionElapsed++;
      this._updateSessionDisplay();
    }, 1000);

    this._updateSessionDisplay();
    this._updateSessionUI();
  }

  _endSession() {
    // Save to HA
    this._callService('game_night', 'end_session', {});

    // Stop session timer
    clearInterval(this._sessionInterval); this._sessionInterval = null;
    this._sessionActive = false;

    // Reset scores locally
    this._players.forEach(p => p.score = 0);
    this._renderScoreboard();
    this._updateSessionDisplay();
    this._updateSessionUI();
  }

  _updateSessionDisplay() {
    const el    = this._qs('session-elapsed');
    const label = this._qs('session-label');

    if (!this._sessionActive) {
      el.textContent = '--:--:--';
      el.classList.remove('active');
      label.textContent = 'Sessão não iniciada';
    } else {
      el.textContent = this._formatDuration(this._sessionElapsed);
      el.classList.add('active');
      label.textContent = '🟢 Sessão em andamento';
    }
  }

  _updateSessionUI() {
    const btn     = this._qs('session-btn');
    const addSect = this._qs('add-player-section');

    if (this._sessionActive) {
      btn.className   = 'btn-session-end';
      btn.textContent = '🔴 Finalizar Sessão';
      // Lock player management
      this._qs('player-input').disabled   = true;
      this._qs('add-player-btn').disabled = true;
      addSect.style.opacity  = '0.4';
      addSect.style.pointerEvents = 'none';
      // Hide remove buttons
      this._qsa('.btn-remove').forEach(b => b.style.display = 'none');
    } else {
      btn.className   = 'btn-session-start';
      btn.textContent = '🟢 Iniciar Sessão';
      this._qs('player-input').disabled   = false;
      this._qs('add-player-btn').disabled = false;
      addSect.style.opacity  = '1';
      addSect.style.pointerEvents = '';
      this._qsa('.btn-remove').forEach(b => b.style.display = '');
    }
  }

  _formatDuration(secs) {
    const h = Math.floor(secs / 3600).toString().padStart(2,'0');
    const m = Math.floor((secs % 3600) / 60).toString().padStart(2,'0');
    const s = (secs % 60).toString().padStart(2,'0');
    return `${h}:${m}:${s}`;
  }

  // ─── Players ───────────────────────────────────────────────────────────────

  _addPlayer(name) {
    if (this._sessionActive) return;
    if (this._players.some(p => p.name.toLowerCase() === name.toLowerCase())) return;
    this._players.push({ name, score: 0 });
    this._renderScoreboard();
    this._clearOrderAndPick();
    this._renderSuggestions();
  }

  _removePlayer(name) {
    if (this._sessionActive) return;
    this._players = this._players.filter(p => p.name !== name);
    if (this._firstPick === name) this._clearPicks();
    this._renderScoreboard();
    this._clearOrderAndPick();
    this._renderSuggestions();
  }

  _changeScore(name, delta) {
    const p = this._players.find(p => p.name === name); if (!p) return;
    p.score = Math.max(0, p.score + delta);
    this._renderScoreboard();
    this._callService('game_night', 'update_score', { player_name: name, score: p.score });
  }

  _renderScoreboard() {
    const list = this._qs('scoreboard-list');
    if (!this._players.length) { list.innerHTML = '<p class="empty-msg">Nenhum jogador ainda</p>'; return; }

    list.innerHTML = this._players.map(p => `
      <div class="player-row">
        <span class="player-name" title="${p.name}">${p.name}</span>
        <button class="btn-icon score-delta" data-name="${p.name}" data-delta="-${this._scoreStep}" style="font-size:.95rem">−</button>
        <span class="player-score">${p.score}</span>
        <button class="btn-icon score-delta" data-name="${p.name}" data-delta="${this._scoreStep}" style="font-size:.95rem">+</button>
        <button class="btn-remove btn-sm-danger remove-player" data-name="${p.name}">✕</button>
      </div>
    `).join('');

    list.querySelectorAll('.score-delta').forEach(btn =>
      btn.addEventListener('click', () => this._changeScore(btn.dataset.name, +btn.dataset.delta))
    );
    list.querySelectorAll('.remove-player').forEach(btn =>
      btn.addEventListener('click', () => this._removePlayer(btn.dataset.name))
    );

    // Reapply session lock to newly rendered buttons
    if (this._sessionActive) {
      list.querySelectorAll('.btn-remove').forEach(b => b.style.display = 'none');
    }
  }

  _renderSuggestions() {
    const el = this._qs('suggestions');
    if (!el) return;

    const currentNames = this._players.map(p => p.name.toLowerCase());
    const available    = this._knownPlayers.filter(n => !currentNames.includes(n.toLowerCase()));

    if (!available.length || this._sessionActive) { el.innerHTML = ''; return; }

    el.innerHTML = available.map(n =>
      `<button class="suggestion-chip" data-name="${n}">+ ${n}</button>`
    ).join('');

    el.querySelectorAll('.suggestion-chip').forEach(chip =>
      chip.addEventListener('click', () => {
        this._addPlayer(chip.dataset.name);
      })
    );
  }

  // ─── Turn Order ────────────────────────────────────────────────────────────

  _shuffleTurns() {
    const el = this._qs('turns-result');
    if (!this._players.length) { el.innerHTML = '<p class="empty-msg">Adicione jogadores primeiro</p>'; return; }
    const shuffled = [...this._players].sort(() => Math.random() - 0.5);
    el.innerHTML = `<ol class="order-list">${shuffled.map((p, i) =>
      `<li class="order-item" style="animation-delay:${i*0.07}s"><span class="order-num">${i+1}.</span><span>${p.name}</span></li>`
    ).join('')}</ol>`;
  }

  // ─── Pick Player ───────────────────────────────────────────────────────────

  _pickFirst() {
    const r1 = this._qs('pick-first-result');
    if (!this._players.length) { r1.innerHTML = '<p class="empty-msg">Adicione jogadores primeiro</p>'; return; }
    const p = this._players[Math.floor(Math.random() * this._players.length)];
    this._firstPick = p.name;
    r1.innerHTML = `<div class="pick-display"><div class="pick-label">1º Sorteado</div><div class="pick-name">🎯 ${p.name}</div></div>`;
    this._qs('pick-second-result').innerHTML = '';
    this._qs('pick-second-btn').style.display = this._players.length > 1 ? '' : 'none';
  }

  _pickSecond() {
    const pool = this._players.filter(p => p.name !== this._firstPick);
    if (!pool.length) return;
    const p = pool[Math.floor(Math.random() * pool.length)];
    this._qs('pick-second-result').innerHTML =
      `<div class="pick-display"><div class="pick-label">2º Sorteado</div><div class="pick-name">🎯 ${p.name}</div></div>`;
  }

  _clearPicks() {
    this._firstPick = null;
    if (this._qs('pick-first-result'))  this._qs('pick-first-result').innerHTML  = '';
    if (this._qs('pick-second-result')) this._qs('pick-second-result').innerHTML = '';
    if (this._qs('pick-second-btn'))    this._qs('pick-second-btn').style.display = 'none';
  }

  _clearOrderAndPick() {
    if (this._qs('turns-result'))  this._qs('turns-result').innerHTML = '';
    this._clearPicks();
  }

  // ─── Admin ─────────────────────────────────────────────────────────────────

  _renderAdminList() {
    const section = this._qs('admin-section');
    if (!this._isAdmin()) { section.style.display = 'none'; return; }
    section.style.display = '';

    const list = this._qs('admin-player-list');
    if (!this._knownPlayers.length) { list.innerHTML = '<p class="empty-msg">Nenhum jogador cadastrado</p>'; return; }

    const activeNames = this._players.map(p => p.name.toLowerCase());

    list.innerHTML = this._knownPlayers.map(name => `
      <div class="admin-player">
        <span class="admin-player-name">${name}</span>
        ${activeNames.includes(name.toLowerCase()) ? '<span class="admin-badge">na sessão</span>' : ''}
        <button class="btn-sm-danger admin-delete" data-name="${name}" title="Deletar permanentemente">🗑️</button>
      </div>
    `).join('');

    list.querySelectorAll('.admin-delete').forEach(btn =>
      btn.addEventListener('click', () => this._deletePlayer(btn.dataset.name))
    );
  }

  _deletePlayer(name) {
    if (!confirm(`Deletar permanentemente "${name}" e todo o histórico? Esta ação não pode ser desfeita.`)) return;
    this._callService('game_night', 'delete_player', { player_name: name });
    // Remove locally too (will be confirmed by hass update)
    this._knownPlayers = this._knownPlayers.filter(n => n !== name);
    this._removePlayer(name);  // remove from current session too if present
    this._renderAdminList();
  }
}

customElements.define('game-night-panel', GameNightPanel);
