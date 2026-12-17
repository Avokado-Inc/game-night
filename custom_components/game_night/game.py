"""Game state for Game Night.

Plain Python with no Home Assistant imports, so it can be unit tested.
Every phone sees the same state: players, scores, turn order and the
session clock. Dice, letters, the timer and "pick a player" stay on each phone.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Any

MAX_PLAYERS = 10
MAX_NAME_LENGTH = 20
MIN_PLAYERS = 2  # a session needs at least this many players


class GameError(ValueError):
    """The action is not allowed in the current state.

    `key` names the entry under "exceptions" in translations/*.json, so Home Assistant can show
    the message in the user's language; `placeholders` fill its {braces}. The plain English
    `message` is the fallback and what tests and logs see.
    """

    def __init__(self, message: str, key: str | None = None, **placeholders: Any) -> None:
        super().__init__(message)
        self.key = key
        self.placeholders = {k: str(v) for k, v in placeholders.items()}


@dataclass
class Game:
    players: list[dict[str, Any]] = field(default_factory=list)  # [{"name": str, "score": int}]
    order: list[str] = field(default_factory=list)  # player names, in turn order
    turn: int = 0  # index in `order` of whose turn it is
    started_at: str | None = None  # ISO time the session started, None when not running

    # ── Persistence ───────────────────────────────────────────────────────────

    def to_dict(self) -> dict[str, Any]:
        return {
            "players": [dict(p) for p in self.players],
            "order": list(self.order),
            "turn": self.turn,
            "started_at": self.started_at,
        }

    @classmethod
    def from_dict(cls, data: Any) -> Game:
        """Rebuild a game from stored data; raise GameError if it is malformed."""
        try:
            players = [{"name": str(p["name"]), "score": int(p["score"])} for p in data["players"]]
            order = [str(n) for n in data["order"]]
            turn = int(data["turn"])
            started_at = data["started_at"]
        except (KeyError, TypeError, ValueError) as err:
            raise GameError(f"Stored game is malformed: {err!r}") from err
        names = {p["name"] for p in players}
        if started_at is not None and not isinstance(started_at, str):
            raise GameError("Stored game is malformed: started_at")
        if not set(order) <= names or (order and not 0 <= turn < len(order)):
            raise GameError("Stored game is malformed: order or turn")
        return cls(players, order, turn, started_at)

    # ── Players ───────────────────────────────────────────────────────────────

    def _find(self, name: str) -> dict[str, Any]:
        for player in self.players:
            if player["name"] == name:
                return player
        raise GameError(f"Unknown player: {name}", "unknown_player", name=name)

    def _clear_order(self) -> None:
        self.order = []
        self.turn = 0

    def add_player(self, name: str) -> None:
        name = name.strip()
        if not name:
            raise GameError("The player name is empty.", "empty_name")
        if len(name) > MAX_NAME_LENGTH:
            raise GameError(
                f"The name can have at most {MAX_NAME_LENGTH} letters.", "name_too_long", max=MAX_NAME_LENGTH
            )
        if self.started_at:
            raise GameError("Players can't be changed while a session is running.", "players_locked")
        if len(self.players) >= MAX_PLAYERS:
            raise GameError(f"At most {MAX_PLAYERS} players.", "too_many_players", max=MAX_PLAYERS)
        if any(p["name"].casefold() == name.casefold() for p in self.players):
            raise GameError(f"{name} is already in the game.", "duplicate_player", name=name)
        self.players.append({"name": name, "score": 0})
        self._clear_order()

    def remove_player(self, name: str) -> None:
        if self.started_at:
            raise GameError("Players can't be changed while a session is running.", "players_locked")
        player = self._find(name)
        self.players.remove(player)
        self._clear_order()

    def change_score(self, name: str, delta: int) -> None:
        if not self.started_at:
            raise GameError("Start the session before changing scores.", "score_needs_session")
        player = self._find(name)
        player["score"] = max(0, player["score"] + delta)

    # ── Turn order ────────────────────────────────────────────────────────────

    def _draw_order(self, rng: random.Random | None = None) -> None:
        names = [p["name"] for p in self.players]
        (rng or random).shuffle(names)
        self.order = names
        self.turn = 0

    def next_turn(self) -> None:
        if not self.started_at:
            raise GameError("Start the session before passing the turn.", "turn_needs_session")
        if not self.order:  # a session saved before the order was drawn at the start
            raise GameError("There is no turn order: end the session and start another.", "no_turn_order")
        self.turn = (self.turn + 1) % len(self.order)

    # ── Session ───────────────────────────────────────────────────────────────

    def start_session(self, now_iso: str, rng: random.Random | None = None) -> None:
        """Start the clock and draw the turn order, which stays until the session ends."""
        if self.started_at:
            raise GameError("A session is already running.", "session_running")
        if len(self.players) < MIN_PLAYERS:
            raise GameError(
                f"Add at least {MIN_PLAYERS} players before starting the session.",
                "not_enough_players",
                min=MIN_PLAYERS,
            )
        self.started_at = now_iso
        self._draw_order(rng)

    def end_session(self) -> None:
        """Stop the clock, zero the scores and clear the turn order. Players stay."""
        if not self.started_at:
            raise GameError("There is no session running.", "no_session")
        self.started_at = None
        for player in self.players:
            player["score"] = 0
        self._clear_order()
