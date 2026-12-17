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


class PodiumTests(unittest.TestCase):
    def scored(self, **scores: int) -> Game:
        g = make(*scores)
        g.start_session(NOW)
        for name, score in scores.items():
            g.change_score(name, score)
        return g

    def test_top_three_in_score_order(self):
        g = self.scored(Ana=3, Bia=9, Caio=5, Duda=1)
        self.assertEqual(
            g.podium(),
            [
                {"rank": 1, "name": "Bia", "score": 9},
                {"rank": 2, "name": "Caio", "score": 5},
                {"rank": 3, "name": "Ana", "score": 3},
            ],
        )

    def test_two_players_give_two_places(self):
        g = self.scored(Ana=4, Bia=7)
        self.assertEqual([(p["rank"], p["name"]) for p in g.podium()], [(1, "Bia"), (2, "Ana")])

    def test_tie_for_first_skips_rank_two(self):
        g = self.scored(Ana=5, Bia=5, Caio=2, Duda=1)
        self.assertEqual([(p["rank"], p["name"]) for p in g.podium()], [(1, "Ana"), (1, "Bia"), (3, "Caio")])

    def test_tie_for_third_lists_everyone_tied(self):
        g = self.scored(Ana=9, Bia=5, Caio=2, Duda=2, Edu=0)
        self.assertEqual([p["rank"] for p in g.podium()], [1, 2, 3, 3])

    def test_four_way_tie_for_first(self):
        g = self.scored(Ana=3, Bia=3, Caio=3, Duda=3)
        self.assertEqual([p["rank"] for p in g.podium()], [1, 1, 1, 1])

    def test_tie_below_third_is_left_out(self):
        g = self.scored(Ana=9, Bia=8, Caio=7, Duda=1, Edu=1)
        self.assertEqual([p["name"] for p in g.podium()], ["Ana", "Bia", "Caio"])

    def test_empty_when_nobody_scored(self):
        self.assertEqual(self.scored(Ana=0, Bia=0).podium(), [])
        self.assertEqual(Game().podium(), [])

    def test_players_on_zero_are_left_out(self):
        g = self.scored(Ana=2, Bia=0, Caio=0)
        self.assertEqual([p["name"] for p in g.podium()], ["Ana"])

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
        g = make("Ana", "Beto")
        g.start_session(NOW)
        g.change_score("Ana", 5)
        g.change_score("Ana", -2)
        self.assertEqual(g.players[0]["score"], 3)
        g.change_score("Ana", -10)
        self.assertEqual(g.players[0]["score"], 0)

    def test_score_of_unknown_player(self):
        g = make("Ana", "Beto")
        g.start_session(NOW)
        with self.assertRaises(GameError):
            g.change_score("Zed", 1)

    def test_score_needs_a_session(self):
        g = make("Ana", "Beto")
        with self.assertRaises(GameError) as ctx:
            g.change_score("Ana", 1)
        self.assertEqual(ctx.exception.key, "score_needs_session")
        self.assertEqual(g.players[0]["score"], 0)
        g.start_session(NOW)
        g.end_session()
        with self.assertRaises(GameError):
            g.change_score("Ana", 1)


class TurnTests(unittest.TestCase):
    def test_next_turn_wraps_around(self):
        g = make("Ana", "Beto", "Caio")
        g.start_session(NOW)
        seen = []
        for _ in range(4):
            seen.append(g.turn)
            g.next_turn()
        self.assertEqual(seen, [0, 1, 2, 0])
        self.assertEqual(g.turn, 1)

    def test_next_turn_without_an_order_is_refused(self):
        # a session saved before the order was drawn at the start
        g = Game.from_dict({**make("Ana", "Beto").to_dict(), "started_at": NOW})
        with self.assertRaises(GameError):
            g.next_turn()

    def test_next_turn_needs_a_session(self):
        g = make("Ana", "Beto")
        g.order = ["Ana", "Beto"]
        with self.assertRaises(GameError):
            g.next_turn()
        self.assertEqual(g.turn, 0)


class SessionTests(unittest.TestCase):
    def test_start_needs_two_players(self):
        for names in ((), ("Ana",)):
            g = make(*names)
            with self.assertRaises(GameError) as ctx:
                g.start_session(NOW)
            self.assertEqual(ctx.exception.key, "not_enough_players")
            self.assertEqual(ctx.exception.placeholders, {"min": "2"})
            self.assertIsNone(g.started_at)
        g = make("Ana", "Beto")
        g.start_session(NOW)
        self.assertEqual(g.started_at, NOW)

    def test_start_twice_is_refused(self):
        g = make("Ana", "Beto")
        g.start_session(NOW)
        with self.assertRaises(GameError):
            g.start_session(NOW)

    def test_players_are_locked_while_running(self):
        g = make("Ana", "Beto")
        g.start_session(NOW)
        with self.assertRaises(GameError):
            g.add_player("Beto")
        with self.assertRaises(GameError):
            g.remove_player("Ana")
        g.change_score("Ana", 3)  # scoring still works
        self.assertEqual(g.players[0]["score"], 3)

    def test_start_draws_an_order_with_everyone(self):
        g = make("Ana", "Beto", "Caio", "Dani")
        g.order, g.turn = ["Ana"], 0  # left over in a saved game
        g.start_session(NOW, random.Random(1))
        self.assertEqual(sorted(g.order), ["Ana", "Beto", "Caio", "Dani"])
        self.assertEqual(g.turn, 0)

    def test_end_zeroes_scores_clears_the_order_and_keeps_players(self):
        g = make("Ana", "Beto")
        g.start_session(NOW)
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
        g.start_session(NOW, random.Random(3))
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


class TranslationTests(unittest.TestCase):
    """Every error key in game.py has a message in every language, with matching placeholders."""

    ROOT = Path(__file__).parent.parent / "custom_components" / "game_night"

    def test_error_keys_are_translated(self):
        import json
        import re

        keys = set(re.findall(r'GameError\(\s*f?"[^"]*",\s*"(\w+)"', (self.ROOT / "game.py").read_text()))
        self.assertTrue(keys)
        for lang in ("en", "pt-BR"):
            messages = json.loads((self.ROOT / "translations" / f"{lang}.json").read_text())["exceptions"]
            self.assertEqual(keys, set(messages), lang)

    def test_error_carries_key_and_placeholders(self):
        with self.assertRaises(GameError) as ctx:
            make("Ana").add_player("ana")
        self.assertEqual(ctx.exception.key, "duplicate_player")
        self.assertEqual(ctx.exception.placeholders, {"name": "ana"})

    def test_panel_strings_match_across_languages(self):
        import re

        js = (self.ROOT / "frontend" / "game-night-panel.js").read_text()
        block = lambda lang: re.search(rf"^  {lang}: \{{(.*?)^  \}},", js, re.S | re.M).group(1)
        keys = lambda text: set(re.findall(r"(?:^|,)\s*(\w+):\s*'", text, re.M))
        self.assertEqual(keys(block("en")), keys(block("pt")))
        for key in ("lettersAll", "lettersEasy", "lettersNoVowels", "lettersNoConsonants"):
            self.assertIn(key, keys(block("en")))

    def test_letter_filters_are_wired_up(self):
        """Every filter the picker offers is handled by letterPool and has a button."""
        import re

        js = (self.ROOT / "frontend" / "game-night-panel.js").read_text()
        filters = re.search(r"LETTER_FILTERS = \[(.*?)\]", js).group(1)
        for name in re.findall(r"'(\w+)'", filters):
            self.assertIn(f"{name}:", js)
            self.assertIn(f"['{name}',", js)

    def test_letter_filter_row_rendered_once(self):
        js = (self.ROOT / "frontend" / "game-night-panel.js").read_text()
        self.assertEqual(js.count("seg('letterfilter'"), 1)


if __name__ == "__main__":
    unittest.main()
