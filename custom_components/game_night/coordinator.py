"""
Game Night Coordinator — updated etapa 3.

Changes:
  - update_score: auto-adds player to session instead of raising ValueError
  - async_end_session: downgraded empty-session log to debug
  - async_delete_player: new method for permanent player removal
"""

import logging
from datetime import datetime

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

_LOGGER = logging.getLogger(__name__)

DOMAIN           = "game_night"
STORAGE_KEY      = "game_night.players"
STORAGE_VERSION  = 1


class GameNightCoordinator:
    def __init__(self, hass: HomeAssistant) -> None:
        self._hass    = hass
        self._store   = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self._data:    dict = {}   # { player_name: { "history": { date: score } } }
        self._session: dict = {}   # { player_name: score }

    # ── Persistence ───────────────────────────────────────────────────────────

    async def async_load(self) -> None:
        stored = await self._store.async_load()
        if stored:
            self._data = stored.get("players", {})
            _LOGGER.info("Game Night: loaded %d player(s) from storage", len(self._data))
        else:
            self._data = {}
            _LOGGER.info("Game Night: no existing data — starting fresh")

    async def _async_save(self) -> None:
        await self._store.async_save({"players": self._data})

    # ── Read helpers ──────────────────────────────────────────────────────────

    @property
    def all_players(self) -> list[str]:
        return list(self._data.keys())

    @property
    def session_players(self) -> list[str]:
        return list(self._session.keys())

    @property
    def session(self) -> dict:
        return dict(self._session)

    def get_history(self, player_name: str) -> dict:
        return dict(self._data.get(player_name, {}).get("history", {}))

    def get_max_score(self, player_name: str) -> int:
        history = self.get_history(player_name)
        return max(history.values(), default=0)

    def get_current_score(self, player_name: str) -> int:
        return self._session.get(player_name, 0)

    # ── Session management ────────────────────────────────────────────────────

    def add_player(self, player_name: str) -> bool:
        is_new = player_name not in self._data
        if is_new:
            self._data[player_name] = {"history": {}}
            _LOGGER.info("Game Night: new player '%s' created", player_name)
        self._session[player_name] = 0
        return is_new

    def remove_player_from_session(self, player_name: str) -> None:
        removed = self._session.pop(player_name, None)
        if removed is not None:
            _LOGGER.info("Game Night: '%s' removed from session", player_name)

    def update_score(self, player_name: str, new_score: int) -> None:
        """
        Set a player's score.  If the player is not yet in the session
        (e.g. after an HA restart cleared in-memory state), they are
        silently added rather than raising an error.
        """
        if player_name not in self._session:
            # Auto-recover: re-register player in session (score reset to 0 then overwritten)
            _LOGGER.info(
                "Game Night: '%s' not in session — auto-adding before score update",
                player_name,
            )
            if player_name not in self._data:
                self._data[player_name] = {"history": {}}
            self._session[player_name] = 0

        self._session[player_name] = new_score
        _LOGGER.debug("Game Night: '%s' → %d pts", player_name, new_score)

    async def async_end_session(self) -> dict:
        if not self._session:
            _LOGGER.debug("Game Night: end_session called with no active players — skipping")
            return {}

        today  = datetime.now().strftime("%Y-%m-%d")
        saved: dict = {}

        for player_name, score in self._session.items():
            if player_name not in self._data:
                self._data[player_name] = {"history": {}}
            self._data[player_name]["history"][today] = score
            saved[player_name] = score
            _LOGGER.info("Game Night: saved — %s scored %d on %s", player_name, score, today)

        await self._async_save()
        return saved

    def reset_session(self) -> None:
        count = len(self._session)
        self._session.clear()
        _LOGGER.info("Game Night: session reset (%d player(s) cleared)", count)

    # ── Player deletion ───────────────────────────────────────────────────────

    async def async_delete_player(self, player_name: str) -> bool:
        """
        Permanently remove a player and all their history.
        Returns True if the player existed, False otherwise.
        """
        found = player_name in self._data
        if found:
            del self._data[player_name]
            _LOGGER.info("Game Night: player '%s' permanently deleted", player_name)
        self._session.pop(player_name, None)
        await self._async_save()
        return found
