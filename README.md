# 🎲 Game Night for Home Assistant

A sidebar panel for board-game nights, made with Home Assistant's own components so it
looks like the rest of Home Assistant. Open it on every phone: the players, scores, turn
order and session clock are shared live.

## Features

| Tool | Description | Shared? |
|---|---|---|
| Dice | d4 to d20, up to 10 dice, with total | each phone |
| Letters | 1 or 2 random letters (for STOP-style games) | each phone |
| Timer | 30 s, 1, 2, 3 or 5 min, with a beep | each phone |
| Players and scores | up to 10 players, score step +1, +5, +10 or your own | **all phones** |
| Turn order | drawn when the session starts, then pass the turn | **all phones** |
| Session clock | start and end a session; the player list locks while it runs | **all phones** |
| Pick a player | a random first (and second) player | each phone |
| Card game rules | Truco (Paulista and Mineiro), poker hands, Blackjack, Uno, Buraco and Pife, with the cards drawn on screen | each phone |

The panel, the setup dialog, the services and the error messages follow the language set in
Home Assistant: English and Brazilian Portuguese (pt-BR) are included, and English is the fallback.
In Portuguese the integration is called **Noite de Jogos**. The entity stays `sensor.game_night`
in every language.

## Installation

Needs Home Assistant 2026.11 or later (the panel uses its current button components).

### Marketplace

1. Open **Settings → Marketplace**.
2. Select **Add from link** and enter `Avokado-Inc/game-night`.
3. Install **Game Night**.
4. Restart Home Assistant.
5. Go to **Settings → Devices & services → Add integration**, choose **Game Night** and submit.
   There is nothing to configure.

The **Game Night** entry then appears in the sidebar. No YAML is needed.

### Manual

Copy `custom_components/game_night/` into your `config/custom_components/` folder, restart
Home Assistant, then add the integration as in steps 4 and 5 above.

## The shared game

One entity, `sensor.game_night`, holds the game. Its state is the number of players; its
attributes are `players` (name and score), `order`, `turn` and `started_at`. The game is
saved, so it survives a restart. The attributes are not written to the recorder database.

## Services

| Service | What it does |
|---|---|
| `game_night.add_player` | add a player (not while a session runs) |
| `game_night.remove_player` | remove a player (not while a session runs) |
| `game_night.change_score` | add or subtract points (only while a session runs); never below zero |
| `game_night.next_turn` | pass the turn to the next player (only while a session runs) |
| `game_night.start_session` | needs 2+ players; start the clock, lock the player list and draw the turn order |
| `game_night.end_session` | stop the clock, zero every score and clear the turn order (the panel first shows a popup with the final top 3) |

## Keeping the screen on

While a session is running the panel asks the browser to keep the screen on (Screen Wake Lock
API). This works in Chrome, Safari and similar browsers, but **not in the Android Home Assistant
app**, whose WebView does not support it. In the app, use an automation that sends the
Companion app's `keep_screen_on` command while the session runs (replace `mobile_app_my_phone`):

```yaml
automation:
  - alias: Game Night keeps the phone awake
    triggers:
      - trigger: state
        entity_id: sensor.game_night
        attribute: started_at
    actions:
      - action: notify.mobile_app_my_phone
        data:
          message: command_screen_on
          data:
            command: >-
              {{ 'keep_screen_on' if state_attr('sensor.game_night', 'started_at') else 0 }}
```

## Known limits

- **Dice, letters, the timer and "pick a player" are not shared.** Each phone has its own. They
  are only on the phone that used them, so nobody else sees a roll or hears the timer.
- **The timer stops when a phone leaves the panel.** Opening another Home Assistant page, closing
  the app or leaving it in the background for a while removes the panel from that phone, and the
  timer is gone. The phone has to start it again. The shared players, scores, turn order and
  session clock are not affected, because they live in Home Assistant.

## Tests

```bash
python3 tests/test_game.py -v
```

## License

MIT
