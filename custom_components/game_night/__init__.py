"""
Game Night integration for Home Assistant.

This integration provides:
  - A custom frontend panel (game-night-panel)
  - Player sensors with all-time high score and session history
  - Services to manage players and scores from the frontend

Services exposed:
  game_night.add_player      — add a player to the current session
  game_night.update_score    — set a player's score for this session
  game_night.end_session     — save session results and update sensors
  game_night.reset_session   — discard the session without saving
"""

import logging

import voluptuous as vol
from homeassistant.components.frontend import async_register_built_in_panel
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.discovery import async_load_platform
from homeassistant.helpers.typing import ConfigType

from .coordinator import GameNightCoordinator
from .sensor import GameNightPlayerSensor

_LOGGER = logging.getLogger(__name__)

DOMAIN = "game_night"

# ── Panel constants ────────────────────────────────────────────────────────────
PANEL_URL = "game-night"
PANEL_TITLE = "Game Night"
PANEL_ICON = "mdi:dice-multiple"
PANEL_COMPONENT = "game-night-panel"
PANEL_JS = "game-night-panel.js"

# ── Service names ──────────────────────────────────────────────────────────────
SERVICE_ADD_PLAYER = "add_player"
SERVICE_UPDATE_SCORE = "update_score"
SERVICE_END_SESSION = "end_session"
SERVICE_RESET_SESSION = "reset_session"

# ── Service schemas ────────────────────────────────────────────────────────────
ADD_PLAYER_SCHEMA = vol.Schema(
    {
        vol.Required("player_name"): cv.string,
    }
)

UPDATE_SCORE_SCHEMA = vol.Schema(
    {
        vol.Required("player_name"): cv.string,
        vol.Required("score"): vol.Coerce(int),
    }
)

EMPTY_SCHEMA = vol.Schema({})


# ── Integration setup ──────────────────────────────────────────────────────────

async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """
    Set up the Game Night integration.

    Steps:
      1. Initialise the shared data store
      2. Create and load the coordinator (restores persisted players)
      3. Register the frontend panel
      4. Load the sensor platform
      5. Register all service handlers
    """

    # 1. Initialise the domain shared storage in hass.data
    hass.data.setdefault(DOMAIN, {
        "coordinator": None,
        "sensors": {},
        "async_add_sensor": None,
    })

    # 2. Create the coordinator and restore any previously saved player data
    coordinator = GameNightCoordinator(hass)
    await coordinator.async_load()
    hass.data[DOMAIN]["coordinator"] = coordinator

    # 3. Register the frontend panel
    async_register_built_in_panel(
        hass,
        component_name="custom",
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        frontend_url_path=PANEL_URL,
        config={
            "_panel_custom": {
                "name": PANEL_COMPONENT,
                "js_url": f"/local/{PANEL_JS}",
                "embed_iframe": False,
                "trust_external_script": True,
            }
        },
        require_admin=False,
    )
    _LOGGER.info("Game Night: panel registered at /%s", PANEL_URL)

    # 4. Load the sensor platform asynchronously
    hass.async_create_task(
        async_load_platform(hass, "sensor", DOMAIN, {}, config)
    )

    # 5. Register service handlers
    _register_services(hass)

    return True


# ── Service handlers ───────────────────────────────────────────────────────────

def _register_services(hass: HomeAssistant) -> None:
    """Register all Game Night service handlers with Home Assistant."""

    async def handle_add_player(call: ServiceCall) -> None:
        """
        Service: game_night.add_player
        Payload: { player_name: "Alice" }

        Adds the player to the current session.
        If they are brand-new, also creates a sensor for them.
        """
        coordinator: GameNightCoordinator = hass.data[DOMAIN]["coordinator"]
        player_name: str = call.data["player_name"].strip()

        if not player_name:
            _LOGGER.error("Game Night: add_player called with empty name")
            return

        is_new = coordinator.add_player(player_name)

        if is_new:
            sensor = GameNightPlayerSensor(coordinator, player_name)
            hass.data[DOMAIN]["sensors"][player_name] = sensor

            add_entities = hass.data[DOMAIN].get("async_add_sensor")
            if add_entities:
                add_entities([sensor], update_before_add=True)
            else:
                _LOGGER.warning(
                    "Game Night: sensor platform not ready yet for '%s'", player_name
                )
        else:
            _push_sensor_update(hass, player_name)

        _LOGGER.info(
            "Game Night: '%s' added to session (new=%s)", player_name, is_new
        )

    async def handle_update_score(call: ServiceCall) -> None:
        """
        Service: game_night.update_score
        Payload: { player_name: "Alice", score: 150 }

        Updates a player's score and refreshes their sensor.
        """
        coordinator: GameNightCoordinator = hass.data[DOMAIN]["coordinator"]
        player_name: str = call.data["player_name"].strip()
        score: int = call.data["score"]

        try:
            coordinator.update_score(player_name, score)
        except ValueError as exc:
            _LOGGER.error("Game Night: update_score failed — %s", exc)
            return

        _push_sensor_update(hass, player_name)

    async def handle_end_session(call: ServiceCall) -> None:
        """
        Service: game_night.end_session
        Payload: (none)

        Saves current session to history, updates sensors, clears session.
        """
        coordinator: GameNightCoordinator = hass.data[DOMAIN]["coordinator"]
        saved = await coordinator.async_end_session()

        for player_name in saved:
            _push_sensor_update(hass, player_name)

        coordinator.reset_session()
        _LOGGER.info("Game Night: session ended and saved for %d player(s)", len(saved))

    async def handle_reset_session(call: ServiceCall) -> None:
        """
        Service: game_night.reset_session
        Payload: (none)

        Discards the session without saving. History is NOT affected.
        """
        coordinator: GameNightCoordinator = hass.data[DOMAIN]["coordinator"]
        players_in_session = list(coordinator.session_players)

        coordinator.reset_session()

        for player_name in players_in_session:
            _push_sensor_update(hass, player_name)

    hass.services.async_register(
        DOMAIN, SERVICE_ADD_PLAYER, handle_add_player, schema=ADD_PLAYER_SCHEMA
    )
    hass.services.async_register(
        DOMAIN, SERVICE_UPDATE_SCORE, handle_update_score, schema=UPDATE_SCORE_SCHEMA
    )
    hass.services.async_register(
        DOMAIN, SERVICE_END_SESSION, handle_end_session, schema=EMPTY_SCHEMA
    )
    hass.services.async_register(
        DOMAIN, SERVICE_RESET_SESSION, handle_reset_session, schema=EMPTY_SCHEMA
    )

    _LOGGER.info("Game Night: services registered")


# ── Internal helpers ───────────────────────────────────────────────────────────

def _push_sensor_update(hass: HomeAssistant, player_name: str) -> None:
    """Push a state update to a player's sensor. Skips silently if not ready."""
    sensor: GameNightPlayerSensor | None = (
        hass.data[DOMAIN]["sensors"].get(player_name)
    )
    if sensor:
        sensor.push_update()
