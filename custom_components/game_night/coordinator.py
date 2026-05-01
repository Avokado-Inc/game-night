"""
Game Night Coordinator.

Central data manager for the integration. Responsibilities:
  - Load and save player data to HA's built-in .storage system
  - Track the current session (in-memory scores)
  - Provide helpers consumed by sensors and services
"""

import logging
from datetime import datetime

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

_LOGGER = logging.getLogger(__name__)

DOMAIN = "game_night"
STORAGE_KEY = "game_night.players"
STORAGE_VERSION = 1


class GameNightCoordinator:
    """
    Manages all player data for the Game Night integration.

    Storage layout (.storage/game_night.players):
    {
        "players": {
            "Alice": { "history": { "2025-05-01": 150, "2025-04-20": 230 } },
            "Bob":   { "history": { "2025-05-01": 90  } }
        }
    }

    Session state (in-memory only, lost on restart):
    {
        "Alice": 120,
        "Bob":   75
    }
    """

    def __init__(self, hass: HomeAssistant) -> None:
        self._hass = hass

        # HA storage helper — writes to .storage/game_night.players
        self._store: Store = Store(hass, STORAGE_VERSION, STORAGE_KEY)

        # Persistent player data loaded from / saved to storage
        # Structure: { player_name: { "history": { date_str: score } } }
        self._data: dict = {}

        # Current session scores (in-memory, not persisted until end_session)
        # Structure: { player_name: score_int }
        self._session: dict = {}

    # ── Persistence ──────────────────────────────────────────────────────────

    async def async_load(self) -> None:
        """Load persisted player data from HA storage on startup."""
        stored = await self._store.async_load()

        if stored:
            self._data = stored.get("players", {})
            _LOGGER.info(
                "Game Night: loaded %d player(s) from storage", len(self._data)
            )
        else:
            self._data = {}
            _LOGGER.info("Game Night: no existing data found — starting fresh")

    async def _async_save(self) -> None:
        """Persist current player data to HA storage."""
        await self._store.async_save({"players": self._data})
        _LOGGER.debug("Game Night: data saved to storage")

    # ── Read helpers ─────────────────────────────────────────────────────────

    @property
    def all_players(self) -> list[str]:
        """Return all known player names (ever registered, not just this session)."""
        return list(self._data.keys())

    @property
    def session_players(self) -> list[str]:
        """Return player names active in the current session."""
        return list(self._session.keys())

    @property
    def session(self) -> dict:
        """Return a copy of the current session scores."""
        return dict(self._session)

    def get_history(self, player_name: str) -> dict:
        """
        Return the full session history for a player.

        Returns:
            dict: { "2025-05-01": 150, "2025-04-20": 230 } or empty dict
        """
        return dict(self._data.get(player_name, {}).get("history", {}))

    def get_max_score(self, player_name: str) -> int:
        """
        Return the highest score ever recorded for a player.
        Used as the sensor's state value.
        """
        history = self.get_history(player_name)
        return max(history.values(), default=0)

    def get_current_score(self, player_name: str) -> int:
        """Return the player's score in the ongoing session (0 if not active)."""
        return self._session.get(player_name, 0)

    # ── Session management ───────────────────────────────────────────────────

    def add_player(self, player_name: str) -> bool:
        """
        Add a player to the current session.

        Creates a new permanent player record if this is their first session.
        Resets their session score to 0 even if they already have history.

        Args:
            player_name: Display name of the player (case-sensitive)

        Returns:
            bool: True if a brand-new player was created, False if they existed
        """
        is_new = player_name not in self._data

        if is_new:
            # First time this player has ever been seen — create their record
            self._data[player_name] = {"history": {}}
            _LOGGER.info("Game Night: new player '%s' created", player_name)

        # Always reset session score when (re-)added to a session
        self._session[player_name] = 0
        return is_new

    def remove_player_from_session(self, player_name: str) -> None:
        """
        Remove a player from the current session.
        Their permanent history is NOT deleted.
        """
        removed = self._session.pop(player_name, None)
        if removed is not None:
            _LOGGER.info(
                "Game Night: '%s' removed from session (score was %d)",
                player_name,
                removed,
            )

    def update_score(self, player_name: str, new_score: int) -> None:
        """
        Set a player's score for the current session.

        Args:
            player_name: Must be an active session player
            new_score:   Absolute score value (not a delta)

        Raises:
            ValueError: If the player is not in the current session
        """
        if player_name not in self._session:
            raise ValueError(
                f"Player '{player_name}' is not in the current session. "
                "Add them first with game_night.add_player."
            )
        self._session[player_name] = new_score
        _LOGGER.debug("Game Night: '%s' score updated to %d", player_name, new_score)

    async def async_end_session(self) -> dict:
        """
        Persist the current session to each player's history and save to storage.

        Uses today's date (YYYY-MM-DD) as the session key.
        If a session for today already exists, it will be overwritten.

        Returns:
            dict: The scores that were saved { player_name: score }
        """
        if not self._session:
            _LOGGER.warning("Game Night: end_session called with no active players")
            return {}

        today = datetime.now().strftime("%Y-%m-%d")
        saved: dict = {}

        for player_name, score in self._session.items():
            # Ensure the player record exists (safety guard)
            if player_name not in self._data:
                self._data[player_name] = {"history": {}}

            self._data[player_name]["history"][today] = score
            saved[player_name] = score

            _LOGGER.info(
                "Game Night: saved session — %s scored %d on %s",
                player_name,
                score,
                today,
            )

        await self._async_save()
        return saved

    def reset_session(self) -> None:
        """
        Discard the current session scores without saving them.
        Player history is NOT affected.
        """
        count = len(self._session)
        self._session.clear()
        _LOGGER.info("Game Night: session reset (%d player(s) cleared)", count)
