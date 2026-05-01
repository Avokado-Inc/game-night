# 🎲 Game Night for Home Assistant

A fully self-contained game-night dashboard panel for Home Assistant.  
One HACS install. No extra dependencies. Just play.

---

## Features

| Tool | Description |
|---|---|
| 🎲 Dice Roller | Multiple dice, d4 to d20 + custom faces, with roll animation |
| 🔤 Letter Randomiser | 1 or 2 letters for stop-game style play |
| ⏱️ Timer | Preset durations (30s, 1min, 2min, 5min) with audio/visual alert |
| 🏆 Scoreboard | Up to 10 players, configurable score steps, synced to HA sensors |
| 🔀 Turn Order | Shuffle player order randomly |
| 🎯 Pick a Player | Pick a random player (with optional exclusion of the first pick) |

---

## Installation

### Via HACS (recommended)
1. Open HACS → Integrations → three-dot menu → Custom repositories
2. Add `https://github.com/your-username/game-night` — category **Integration**
3. Install **Game Night** and restart Home Assistant

### Manual
1. Copy `custom_components/game_night/` to your `config/custom_components/` folder
2. Copy `www/game-night-panel.js` to your `config/www/` folder
3. Restart Home Assistant

---

## Configuration

Add to `configuration.yaml`:

```yaml
game_night:
```

That's it. The panel registers itself automatically.

---

## Sensor data

Each player gets a sensor `sensor.game_night_<player_name>` with:
- **State**: highest score ever recorded
- **Attributes**: one entry per session date with the score achieved

---

## License

MIT
