"""The one sensor that every phone reads the shared game from."""

from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .coordinator import GameNightCoordinator

DOMAIN = "game_night"


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities([GameNightSensor(hass.data[DOMAIN])])


class GameNightSensor(SensorEntity):
    """State: how many players. Attributes: players, order, turn, started_at, podium."""

    _attr_should_poll = False
    _attr_name = "Game Night"
    _attr_unique_id = "game_night_state"
    _attr_icon = "mdi:dice-multiple"
    # Keeps the attributes out of the database; only the state (player count) is recorded.
    _unrecorded_attributes = frozenset({"players", "order", "turn", "started_at", "podium"})

    def __init__(self, coordinator: GameNightCoordinator) -> None:
        self._coordinator = coordinator

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self._coordinator.add_listener(self.async_write_ha_state))

    @property
    def native_value(self) -> int:
        return len(self._coordinator.game.players)

    @property
    def extra_state_attributes(self) -> dict:
        game = self._coordinator.game
        # podium: the current top 3, so the panel can show it when the session ends
        return {**game.to_dict(), "podium": game.podium()}
