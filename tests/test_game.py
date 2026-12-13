"""Unit tests for game.py. Run: python3 -m unittest discover -s tests -v

game.py is loaded by path: the package __init__ imports Home Assistant,
which is not needed (or installed) to test the game rules.
"""

import importlib.util
import random
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True  # keep __pycache__ out of the repo

_PATH = Path(__file__).parent.parent / "custom_components" / "game_night" / "game.py"
_spec = importlib.util.spec_from_file_location("game_night_game", _PATH)
game = importlib.util.module_from_spec(_spec)
# dataclasses looks the module up by name while the class is being built
sys.modules["game_night_game"] = game
_spec.loader.exec_module(game)

Game, GameError = game.Game, game.GameError

NOW = "2026-12-07T20:00:00+00:00"


def make(*names: str) -> Game:
    g = Game()
    for name in names:
        g.add_player(name)
    return g


class PlayerTests(unittest.TestCase):
    def test_add_strips_name(self):
        g = make("  Ana ")
        self.assertEqual(g.players, [{"name": "Ana", "score": 0}])

    def test_add_rejects_empty_and_too_long(self):
        g = Game()
        with self.assertRaises(GameError):
            g.add_player("   ")
        with self.assertRaises(GameError):
            g.add_player("x" * (game.MAX_NAME_LENGTH + 1))
        g.add_player("x" * game.MAX_NAME_LENGTH)

    def test_add_rejects_duplicate_ignoring_case(self):
        g = make("Ana")
        with self.assertRaises(GameError):
            g.add_player("ANA")
        self.assertEqual(len(g.players), 1)

    def test_add_stops_at_max_players(self):
        g = make(*[f"P{i}" for i in range(game.MAX_PLAYERS)])
        with self.assertRaises(GameError):
            g.add_player("One too many")

    def test_add_and_remove_clear_the_turn_order(self):
        # an order without a session can only come from a saved game
        g = make("Ana", "Beto")
        g.order = ["Ana", "Beto"]
        g.add_player("Caio")
        self.assertEqual((g.order, g.turn), ([], 0))
        g.order, g.turn = ["Ana", "Beto", "Caio"], 1
        g.remove_player("Ana")
        self.assertEqual((g.order, g.turn), ([], 0))
        self.assertEqual([p["name"] for p in g.players], ["Beto", "Caio"])

    def test_remove_unknown_player(self):
        with self.assertRaises(GameError):
            make("Ana").remove_player("Zed")

    def test_score_never_goes_below_zero(self):
        g = make("Ana")
        g.change_score("Ana", 5)
        g.change_score("Ana", -2)
        self.assertEqual(g.players[0]["score"], 3)
        g.change_score("Ana", -10)
        self.assertEqual(g.players[0]["score"], 0)

    def test_score_of_unknown_player(self):
        with self.assertRaises(GameError):
            make("Ana").change_score("Zed", 1)


class TurnTests(unittest.TestCase):
    def test_shuffle_keeps_everyone_and_resets_turn(self):
        g = make("Ana", "Beto", "Caio", "Dani")
        g.start_session(NOW)
        g.shuffle_order(random.Random(1))
        g.next_turn()
        g.shuffle_order(random.Random(2))
        self.assertEqual(sorted(g.order), ["Ana", "Beto", "Caio", "Dani"])
        self.assertEqual(g.turn, 0)

    def test_shuffle_needs_a_session(self):
        g = make("Ana", "Beto")
        with self.assertRaises(GameError):
            g.shuffle_order()
        self.assertEqual(g.order, [])

    def test_next_turn_wraps_around(self):
        g = make("Ana", "Beto", "Caio")
        g.start_session(NOW)
        g.shuffle_order()
        seen = []
        for _ in range(4):
            seen.append(g.turn)
            g.next_turn()
        self.assertEqual(seen, [0, 1, 2, 0])
        self.assertEqual(g.turn, 1)

    def test_next_turn_needs_an_order(self):
        g = make("Ana")
        g.start_session(NOW)
        with self.assertRaises(GameError):
            g.next_turn()

    def test_next_turn_needs_a_session(self):
        g = make("Ana", "Beto")
        g.order = ["Ana", "Beto"]
        with self.assertRaises(GameError):
            g.next_turn()
        self.assertEqual(g.turn, 0)


class SessionTests(unittest.TestCase):
    def test_start_needs_players(self):
        with self.assertRaises(GameError):
            Game().start_session(NOW)

    def test_start_twice_is_refused(self):
        g = make("Ana")
        g.start_session(NOW)
        with self.assertRaises(GameError):
            g.start_session(NOW)

    def test_players_are_locked_while_running(self):
        g = make("Ana")
        g.start_session(NOW)
        with self.assertRaises(GameError):
            g.add_player("Beto")
        with self.assertRaises(GameError):
            g.remove_player("Ana")
        g.change_score("Ana", 3)  # scoring still works
        self.assertEqual(g.players[0]["score"], 3)

    def test_start_drops_an_order_left_in_a_saved_game(self):
        g = make("Ana", "Beto")
        g.order, g.turn = ["Beto", "Ana"], 1
        g.start_session(NOW)
        self.assertEqual((g.order, g.turn), ([], 0))

    def test_end_zeroes_scores_clears_the_order_and_keeps_players(self):
        g = make("Ana", "Beto")
        g.start_session(NOW)
        g.shuffle_order()
        g.next_turn()
        g.change_score("Ana", 7)
        g.end_session()
        self.assertIsNone(g.started_at)
        self.assertEqual([p["score"] for p in g.players], [0, 0])
        self.assertEqual((g.order, g.turn), ([], 0))
        self.assertEqual(len(g.players), 2)
        g.add_player("Caio")  # unlocked again

    def test_end_without_session(self):
        with self.assertRaises(GameError):
            make("Ana").end_session()


class StorageTests(unittest.TestCase):
    def test_round_trip(self):
        g = make("Ana", "Beto")
        g.start_session(NOW)
        g.shuffle_order(random.Random(3))
        g.next_turn()
        g.change_score("Beto", 4)
        copy = Game.from_dict(g.to_dict())
        self.assertEqual(copy, g)

    def test_to_dict_is_a_copy(self):
        g = make("Ana")
        data = g.to_dict()
        data["players"][0]["score"] = 99
        self.assertEqual(g.players[0]["score"], 0)

    def test_malformed_data_is_refused(self):
        good = make("Ana", "Beto").to_dict()
        bad_cases = [
            None,
            {},
            {**good, "players": "nope"},
            {**good, "players": [{"name": "Ana"}]},
            {**good, "order": ["Zed"]},
            {**good, "order": ["Ana"], "turn": 1},
            {**good, "started_at": 5},
        ]
        for data in bad_cases:
            with self.subTest(data=data):
                with self.assertRaises(GameError):
                    Game.from_dict(data)


if __name__ == "__main__":
    unittest.main()
