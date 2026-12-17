"""Game Night: a sidebar panel for board games, shared between the phones.

Services:
  game_night.add_player      add a player
  game_night.remove_player   remove a player
  game_night.change_score    add or subtract points (delta; only while a session runs)
  game_night.next_turn       pass the turn to the next player (only while a session runs)
  game_night.start_session   (2+ players) start the clock, lock the player list, draw the turn order
  game_night.end_session     stop the clock, zero the scores and clear the turn order
"""

from collections.abc import Callable
from pathlib import Path

import voluptuous as vol
from homeassistant.components.frontend import async_register_built_in_panel, async_remove_panel
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration
from homeassistant.util import dt as dt_util

from .coordinator import GameNightCoordinator
from .game import Game, GameError

DOMAIN = "game_night"
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
PLATFORMS = ["sensor"]
# Sidebar and setup title per language (the server's language; the panel itself follows each
# user's own language). Add a language here and in frontend/game-night-panel.js.
TITLES = {"en": "Game Night", "pt": "Noite de Jogos"}

PANEL_URL = "game-night"
PANEL_COMPONENT = "game-night-panel"
JS_URL = "/game_night_static/game-night-panel.js"
JS_FILE = Path(__file__).parent / "frontend" / "game-night-panel.js"

NAME_SCHEMA = vol.Schema({vol.Required("player_name"): cv.string})
SCORE_SCHEMA = vol.Schema(
    {
        vol.Required("player_name"): cv.string,
        vol.Required("delta"): vol.All(vol.Coerce(int), vol.Range(min=-999, max=999)),
    }
)
EMPTY_SCHEMA = vol.Schema({})

# service name -> (schema, what it does to the game)
SERVICES: dict[str, tuple[vol.Schema, Callable[[Game, dict], None]]] = {
    "add_player": (NAME_SCHEMA, lambda g, d: g.add_player(d["player_name"])),
    "remove_player": (NAME_SCHEMA, lambda g, d: g.remove_player(d["player_name"])),
    "change_score": (SCORE_SCHEMA, lambda g, d: g.change_score(d["player_name"], d["delta"])),
    "next_turn": (EMPTY_SCHEMA, lambda g, d: g.next_turn()),
    "start_session": (EMPTY_SCHEMA, lambda g, d: g.start_session(dt_util.utcnow().isoformat())),
    "end_session": (EMPTY_SCHEMA, lambda g, d: g.end_session()),
}


def title_for(hass: HomeAssistant) -> str:
    """The integration's display name in the language Home Assistant is set to."""
    return TITLES.get(hass.config.language.split("-")[0].lower(), TITLES["en"])


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    # The panel's JS lives inside this integration, so installing the integration is enough.
    # A static path can't be removed again, so it is registered once, here.
    await hass.http.async_register_static_paths(
        [StaticPathConfig(JS_URL, str(JS_FILE), cache_headers=False)]
    )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    coordinator = GameNightCoordinator(hass)
    await coordinator.async_load()
    hass.data[DOMAIN] = coordinator

    async_register_built_in_panel(
        hass,
        component_name="custom",
        sidebar_title=title_for(hass),
        sidebar_icon="mdi:dice-multiple",
        frontend_url_path=PANEL_URL,
        config={
            "_panel_custom": {
                "name": PANEL_COMPONENT,
                # the version in the URL makes phones fetch the new file after an update
                "js_url": f"{JS_URL}?v={(await async_get_integration(hass, DOMAIN)).version}",
                "embed_iframe": False,
                "trust_external_script": False,
            }
        },
        require_admin=False,
    )

    for name, (schema, action) in SERVICES.items():
        hass.services.async_register(DOMAIN, name, _handler(coordinator, action), schema=schema)

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    async_remove_panel(hass, PANEL_URL)
    for name in SERVICES:
        hass.services.async_remove(DOMAIN, name)
    hass.data.pop(DOMAIN, None)
    return True


def _handler(coordinator: GameNightCoordinator, action: Callable[[Game, dict], None]):
    async def handle(call: ServiceCall) -> None:
        try:
            action(coordinator.game, call.data)
        except GameError as err:
            raise ServiceValidationError(
                str(err),
                translation_domain=DOMAIN,
                translation_key=err.key,
                translation_placeholders=err.placeholders,
            ) from err
        coordinator.async_changed()

    return handle
