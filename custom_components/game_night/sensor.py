"""
Game Night sensor platform.

One sensor is created per registered player:

    sensor.game_night_alice
    ├── state      : 230           (highest score ever)
    └── attributes
        ├── history               : { "2025-05-01": 150, "2025-04-20": 230 }
        ├── current_session_score : 120
        ├── sessions_played       : 2
        └── friendly_name         : "Game Night · Alice"
"""

import logging

from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .coordinator import GameNightCoordinator

_LOGGER = logging.getLogger(__name__)

DOMAIN = "game_night"


async def async_setup_platform(
    hass: HomeAssistant,
    config: dict,
    async_add_entities: AddEntitiesCallback,
    discovery_info: dict | None = None,
) -> None:
    """
    Set up the Game Night sensor platform.

    Called once by HA after async_setup() in __init__.py.
    Restores sensors for any players already in storage, then
    stores the async_add_entities callback so __init__.py services
    can dynamically add new sensors later.
    """
    coordinator: GameNightCoordinator = hass.data[DOMAIN]["coordinator"]

    # Store the callback so services can create new sensors on the fly
    hass.data[DOMAIN]["async_add_sensor"] = async_add_entities

    # Restore sensors for players that already existed before this HA boot
    existing_sensors: list[GameNightPlayerSensor] = []

    for player_name in coordinator.all_players:
        sensor = GameNightPlayerSensor(coordinator, player_name)
        hass.data[DOMAIN]["sensors"][player_name] = sensor
        existing_sensors.append(sensor)
        _LOGGER.info("Game Night: restored sensor for '%s'", player_name)

    if existing_sensors:
        async_add_entities(existing_sensors, update_before_add=True)


class GameNightPlayerSensor(SensorEntity):
    """
    Represents a single Game Night player.

    State   = all-time highest score (int)
    Attrs   = full session history + live session score
    """

    # Tell HA this sensor holds a running measurement (not a fixed value)
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_icon = "mdi:account-star"
    _attr_native_unit_of_measurement = "pts"
    _attr_should_poll = False  # We push updates manually via async_write_ha_state

    def __init__(self, coordinator: GameNightCoordinator, player_name: str) -> None:
        self._coordinator = coordinator
        self._player_name = player_name

        # Entity identifiers used by HA
        safe_name = player_name.lower().replace(" ", "_")
        self._attr_unique_id = f"game_night_player_{safe_name}"
        self._attr_name = f"Game Night · {player_name}"

    # ── State ─────────────────────────────────────────────────────────────────

    @property
    def native_value(self) -> int:
        """
        The sensor's main state: the player's all-time highest score.
        Updated whenever a session is ended and saved.
        """
        return self._coordinator.get_max_score(self._player_name)

    # ── Attributes ────────────────────────────────────────────────────────────

    @property
    def extra_state_attributes(self) -> dict:
        """
        Extra attributes exposed on the sensor entity.

        history               — all saved sessions { "YYYY-MM-DD": score }
        current_session_score — live score in the ongoing session
        sessions_played       — total number of completed sessions
        """
        history = self._coordinator.get_history(self._player_name)
        return {
            "history": history,
            "current_session_score": self._coordinator.get_current_score(
                self._player_name
            ),
            "sessions_played": len(history),
        }

    # ── Public helpers ────────────────────────────────────────────────────────

    def push_update(self) -> None:
        """
        Notify HA that this sensor's state or attributes have changed.

        Called by services in __init__.py after modifying coordinator data.
        Using push updates (write_ha_state) avoids unnecessary polling.
        """
        self.async_write_ha_state()


    @property
    def available(self) -> bool:
        """Return False if the player was deleted (graceful disappearance)."""
        return self._player_name in self._coordinator.all_players
