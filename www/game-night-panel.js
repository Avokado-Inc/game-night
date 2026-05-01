/**
 * game-night-panel.js
 *
 * Game Night — Home Assistant Frontend Panel
 * A custom Web Component that provides gaming utilities:
 *   - Dice roller (multiple dice, customisable faces)
 *   - Letter randomiser (up to 2 letters, stop-game style)
 *   - Countdown timer (preset durations + visual/audio alert)
 *   - Scoreboard (up to 10 players, synced to HA sensors)
 *   - Turn order selector and random player picker
 *
 * No external dependencies — uses only native Web APIs.
 */

class GameNightPanel extends HTMLElement {
  // ─── Web Component lifecycle ────────────────────────────────────────────────

  constructor() {
    super();

    /** @type {Object} Home Assistant object injected by the frontend */
    this._hass = null;

    /** @type {ShadowRoot} Isolated DOM for this component */
    this._shadowRoot = this.attachShadow({ mode: "open" });
  }

  /**
   * Called by HA when the hass object is updated.
   * @param {Object} hass - The Home Assistant frontend object
   */
  set hass(hass) {
    this._hass = hass;

    // First render
    if (!this._initialised) {
      this._initialised = true;
      this._render();
    }
  }

  /**
   * Called once when the element is inserted into the DOM.
   */
  connectedCallback() {
    // Panel config is available here if needed in the future
    this._panelConfig = this.getAttribute("panel") || "{}";
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  /**
   * Builds the initial HTML and CSS of the panel inside the Shadow DOM.
   * Tool sections are injected as separate sub-components in later etapas.
   */
  _render() {
    this._shadowRoot.innerHTML = `
      <style>
        /* ── Reset & base ── */
        *, *::before, *::after {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }

        :host {
          display: block;
          height: 100%;
          font-family: var(--primary-font-family, "Roboto", sans-serif);
          background: var(--primary-background-color, #111);
          color: var(--primary-text-color, #fff);
          overflow-y: auto;
        }

        /* ── Layout ── */
        .panel-header {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 20px 24px 12px;
          border-bottom: 1px solid var(--divider-color, rgba(255,255,255,0.1));
        }

        .panel-header h1 {
          font-size: 1.4rem;
          font-weight: 500;
          letter-spacing: 0.5px;
        }

        .panel-header .icon {
          font-size: 1.6rem;
        }

        .panel-content {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
          gap: 20px;
          padding: 24px;
          max-width: 1400px;
          margin: 0 auto;
        }

        /* ── Cards ── */
        .tool-card {
          background: var(--card-background-color, #1c1c1e);
          border-radius: 16px;
          padding: 20px;
          border: 1px solid var(--divider-color, rgba(255,255,255,0.08));
        }

        .tool-card h2 {
          font-size: 0.85rem;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 1px;
          color: var(--secondary-text-color, #aaa);
          margin-bottom: 16px;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        /* ── Status badge ── */
        .status {
          font-size: 0.8rem;
          padding: 4px 10px;
          border-radius: 20px;
          background: var(--accent-color, #7c4dff22);
          color: var(--accent-color, #7c4dff);
        }

        /* ── Placeholder content ── */
        .placeholder {
          text-align: center;
          padding: 32px 16px;
          color: var(--secondary-text-color, #666);
          font-size: 0.9rem;
        }
        .placeholder span {
          display: block;
          font-size: 2rem;
          margin-bottom: 8px;
        }
      </style>

      <div class="panel-header">
        <span class="icon">🎲</span>
        <h1>Game Night</h1>
        <span class="status">v1.0</span>
      </div>

      <div class="panel-content">

        <!-- Dice Roller — Etapa 5 -->
        <div class="tool-card" id="section-dice">
          <h2>🎲 Dice Roller</h2>
          <div class="placeholder">
            <span>🎲</span>Coming in Etapa 5
          </div>
        </div>

        <!-- Letter Randomiser — Etapa 5 -->
        <div class="tool-card" id="section-letters">
          <h2>🔤 Letter Randomiser</h2>
          <div class="placeholder">
            <span>🔤</span>Coming in Etapa 5
          </div>
        </div>

        <!-- Timer — Etapa 5 -->
        <div class="tool-card" id="section-timer">
          <h2>⏱️ Timer</h2>
          <div class="placeholder">
            <span>⏱️</span>Coming in Etapa 5
          </div>
        </div>

        <!-- Scoreboard — Etapa 6 -->
        <div class="tool-card" id="section-scoreboard">
          <h2>🏆 Scoreboard</h2>
          <div class="placeholder">
            <span>🏆</span>Coming in Etapa 6
          </div>
        </div>

        <!-- Turn Order — Etapa 7 -->
        <div class="tool-card" id="section-turns">
          <h2>🔀 Turn Order</h2>
          <div class="placeholder">
            <span>🔀</span>Coming in Etapa 7
          </div>
        </div>

        <!-- Random Player — Etapa 7 -->
        <div class="tool-card" id="section-pick">
          <h2>🎯 Pick a Player</h2>
          <div class="placeholder">
            <span>🎯</span>Coming in Etapa 7
          </div>
        </div>

      </div>
    `;
  }
}

// Register the Web Component with the browser
customElements.define("game-night-panel", GameNightPanel);
