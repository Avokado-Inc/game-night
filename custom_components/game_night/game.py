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


class GameError(ValueError):
    """The action is not allowed in the current state. The message is shown to the user."""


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
        raise GameError(f"Jogador desconhecido: {name}")

    def _clear_order(self) -> None:
        self.order = []
        self.turn = 0

    def add_player(self, name: str) -> None:
        name = name.strip()
        if not name:
            raise GameError("O nome do jogador está vazio.")
        if len(name) > MAX_NAME_LENGTH:
            raise GameError(f"O nome pode ter no máximo {MAX_NAME_LENGTH} letras.")
        if self.started_at:
            raise GameError("Não dá para mudar os jogadores com a sessão em andamento.")
        if len(self.players) >= MAX_PLAYERS:
            raise GameError(f"No máximo {MAX_PLAYERS} jogadores.")
        if any(p["name"].casefold() == name.casefold() for p in self.players):
            raise GameError(f"{name} já está no jogo.")
        self.players.append({"name": name, "score": 0})
        self._clear_order()

    def remove_player(self, name: str) -> None:
        if self.started_at:
            raise GameError("Não dá para mudar os jogadores com a sessão em andamento.")
        player = self._find(name)
        self.players.remove(player)
        self._clear_order()

    def change_score(self, name: str, delta: int) -> None:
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
            raise GameError("Inicie a sessão antes de passar o turno.")
        if not self.order:  # a session saved before the order was drawn at the start
            raise GameError("Sem ordem de turnos: finalize a sessão e inicie outra.")
        self.turn = (self.turn + 1) % len(self.order)

    # ── Session ───────────────────────────────────────────────────────────────

    def start_session(self, now_iso: str, rng: random.Random | None = None) -> None:
        """Start the clock and draw the turn order, which stays until the session ends."""
        if self.started_at:
            raise GameError("A sessão já está em andamento.")
        if not self.players:
            raise GameError("Adicione pelo menos um jogador antes de iniciar a sessão.")
        self.started_at = now_iso
        self._draw_order(rng)

    def end_session(self) -> None:
        """Stop the clock, zero the scores and clear the turn order. Players stay."""
        if not self.started_at:
            raise GameError("Não há sessão em andamento.")
        self.started_at = None
        for player in self.players:
            player["score"] = 0
        self._clear_order()
