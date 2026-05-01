"""
Game Night integration for Home Assistant — updated etapa 3.

Services:
  game_night.add_player      — add a player to the current session
  game_night.update_score    — set a player's score (auto-adds to session if absent)
  game_night.end_session     — save + clear session
  game_night.reset_session   — discard session without saving
  game_night.delete_player   — permanently delete a player and their sensor (admin)
"""

import logging

import voluptuous as vol
from homeassistant.components.frontend import async_register_built_in_panel
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.helpers import config_validation as cv, entity_registry as er
from homeassistant.helpers.discovery import async_load_platform
from homeassistant.helpers.typing import ConfigType

from .coordinator import GameNightCoordinator
from .sensor import GameNightPlayerSensor

_LOGGER = logging.getLogger(__name__)

DOMAIN          = "game_night"
PANEL_URL       = "game-night"
PANEL_TITLE     = "Game Night"
PANEL_ICON      = "mdi:dice-multiple"
PANEL_COMPONENT = "game-night-panel"
PANEL_JS        = "game-night-panel.js"

SERVICE_ADD_PLAYER    = "add_player"
SERVICE_UPDATE_SCORE  = "update_score"
SERVICE_END_SESSION   = "end_session"
SERVICE_RESET_SESSION = "reset_session"
SERVICE_DELETE_PLAYER = "delete_player"

ADD_PLAYER_SCHEMA = vol.Schema({vol.Required("player_name"): cv.string})

UPDATE_SCORE_SCHEMA = vol.Schema({
    vol.Required("player_name"): cv.string,
    vol.Required("score"): vol.Coerce(int),
})

DELETE_PLAYER_SCHEMA = vol.Schema({vol.Required("player_name"): cv.string})

EMPTY_SCHEMA = vol.Schema({})


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    hass.data.setdefault(DOMAIN, {
        "coordinator":       None,
        "sensors":           {},
        "async_add_sensor":  None,
    })

    coordinator = GameNightCoordinator(hass)
    await coordinator.async_load()
    hass.data[DOMAIN]["coordinator"] = coordinator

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

    hass.async_create_task(async_load_platform(hass, "sensor", DOMAIN, {}, config))
    _register_services(hass)
    return True


def _register_services(hass: HomeAssistant) -> None:

    async def handle_add_player(call: ServiceCall) -> None:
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
                _LOGGER.warning("Game Night: sensor platform not ready yet for '%s'", player_name)
        else:
            _push_sensor_update(hass, player_name)

        _LOGGER.info("Game Night: '%s' added to session (new=%s)", player_name, is_new)

    async def handle_update_score(call: ServiceCall) -> None:
        coordinator: GameNightCoordinator = hass.data[DOMAIN]["coordinator"]
        player_name: str = call.data["player_name"].strip()
        score: int = call.data["score"]

        # coordinator.update_score now handles auto-adding gracefully
        coordinator.update_score(player_name, score)
        _push_sensor_update(hass, player_name)

    async def handle_end_session(call: ServiceCall) -> None:
        coordinator: GameNightCoordinator = hass.data[DOMAIN]["coordinator"]
        saved = await coordinator.async_end_session()
        for player_name in saved:
            _push_sensor_update(hass, player_name)
        coordinator.reset_session()
        _LOGGER.info("Game Night: session ended, %d player(s) saved", len(saved))

    async def handle_reset_session(call: ServiceCall) -> None:
        coordinator: GameNightCoordinator = hass.data[DOMAIN]["coordinator"]
        players_in_session = list(coordinator.session_players)
        coordinator.reset_session()
        for player_name in players_in_session:
            _push_sensor_update(hass, player_name)

    async def handle_delete_player(call: ServiceCall) -> None:
        coordinator: GameNightCoordinator = hass.data[DOMAIN]["coordinator"]
        player_name: str = call.data["player_name"].strip()

        found = await coordinator.async_delete_player(player_name)

        if not found:
            _LOGGER.warning("Game Night: delete_player — '%s' not found", player_name)
            return

        # Remove sensor from entity registry so it disappears without a restart
        sensor: GameNightPlayerSensor | None = hass.data[DOMAIN]["sensors"].pop(player_name, None)
        if sensor:
            registry = er.async_get(hass)
            entry = registry.async_get(sensor.entity_id)
            if entry:
                registry.async_remove(sensor.entity_id)
                _LOGGER.info("Game Night: entity '%s' removed from registry", sensor.entity_id)

        _LOGGER.info("Game Night: player '%s' permanently deleted", player_name)

    hass.services.async_register(DOMAIN, SERVICE_ADD_PLAYER,    handle_add_player,    schema=ADD_PLAYER_SCHEMA)
    hass.services.async_register(DOMAIN, SERVICE_UPDATE_SCORE,  handle_update_score,  schema=UPDATE_SCORE_SCHEMA)
    hass.services.async_register(DOMAIN, SERVICE_END_SESSION,   handle_end_session,   schema=EMPTY_SCHEMA)
    hass.services.async_register(DOMAIN, SERVICE_RESET_SESSION, handle_reset_session, schema=EMPTY_SCHEMA)
    hass.services.async_register(DOMAIN, SERVICE_DELETE_PLAYER, handle_delete_player, schema=DELETE_PLAYER_SCHEMA)
    _LOGGER.info("Game Night: services registered")


def _push_sensor_update(hass: HomeAssistant, player_name: str) -> None:
    sensor: GameNightPlayerSensor | None = hass.data[DOMAIN]["sensors"].get(player_name)
    if sensor:
        sensor.push_update()
