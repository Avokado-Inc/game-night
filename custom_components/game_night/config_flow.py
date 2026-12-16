"""Setup from the UI: one click, nothing to configure."""

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from . import title_for

DOMAIN = "game_night"


class GameNightConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None) -> ConfigFlowResult:
        # manifest.json has "single_config_entry", so Home Assistant refuses a second one.
        if user_input is not None:
            return self.async_create_entry(title=title_for(self.hass), data={})
        return self.async_show_form(step_id="user")
