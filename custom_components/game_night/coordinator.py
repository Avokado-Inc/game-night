"""Keeps the shared game, saves it, and tells the sensor when it changed."""

import logging
from collections.abc import Callable

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.storage import Store

from .game import Game, GameError

_LOGGER = logging.getLogger(__name__)

STORAGE_KEY = "game_night.session"
STORAGE_VERSION = 1
SAVE_DELAY = 2  # seconds: several taps on a score become one write


class GameNightCoordinator:
    def __init__(self, hass: HomeAssistant) -> None:
        self._store = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self._listeners: list[Callable[[], None]] = []
        self.game = Game()

    async def async_load(self) -> None:
        stored = await self._store.async_load()
        if not stored:
            return
        try:
            self.game = Game.from_dict(stored)
        except GameError as err:
            _LOGGER.warning("Game Night: ignoring the saved game, starting empty (%s)", err)

    @callback
    def add_listener(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Call `listener` after every change; returns the function that removes it."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener)

    @callback
    def async_changed(self) -> None:
        self._store.async_delay_save(self.game.to_dict, SAVE_DELAY)
        for listener in list(self._listeners):
            listener()
