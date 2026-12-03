# Home Assistant (lights, air conditioners, …)

Controls can drive smart-home devices through [Home Assistant](https://www.home-assistant.io/), which supports most light and AC brands and can still be linked to Google Home for voice. Google's own Home APIs are mobile-app only, and its server API (SDM) covers Nest devices only, so webctr talks to Home Assistant instead.

1. In Home Assistant, open your profile → Security → **Long-lived access tokens** and create one.
2. `webctr set ha_url=http://homeassistant.local:8123`, `webctr set ha_token=<token>`, then `webctr restart` (see [the `webctr` command](running.md#webctr-command)).
3. In webctr, add or edit a control and fill in **Home Assistant entity**, such as `light.living_room` or `climate.bedroom` (Settings → Devices & services → Entities shows the ids). The field appears once the server has `HA_URL`.

What each control does with an entity:

| Control      | Action                                                                                                                                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Switch       | `turn_on` / `turn_off` (covers open/close, locks lock/unlock)                                                                                                                                                                            |
| Button       | toggle; a `scene` or `script` runs, a `button` entity is pressed                                                                                                                                                                         |
| Slider, knob | `light`: brightness % (0 turns it off) · `climate`/`water_heater`: target temperature · `fan`: speed % · `cover`: position % · `media_player`: volume % · `humidifier`: humidity % · `number`/`input_number`: the value itself |

For an air conditioner, use a switch for power and a knob with, say, min 16, max 30, step 0.5 for the temperature. A button may have both a key and an entity; both are sent. A failed Home Assistant call shows as an undelivered input. The token stays on the server and never reaches the page.
