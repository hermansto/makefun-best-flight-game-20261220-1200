# FROSTHAUL — Per-Surface Wing Icing & De-Ice Boots (480 Sorties)

Offline daytime Arctic icing flight simulator built for the make.fun bounty [best-flight-game-20261220-1200](https://make.fun/bounty/best-flight-game-20261220-1200) ([competition page](https://make.fun/c/best-flight-game-20261220-1200)).

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/hermansto/makefun-best-flight-game-20261220-1200/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/hermansto/makefun-best-flight-game-20261220-1200/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

## Core Mechanic & 480-Sortie Generator (`game/src/sorties.js`)
- **6 Airframes × 4 Icing Fronts × 5 Payloads × 4 Wind Regimes = 480 Deterministic Sorties** (`FH-0001` through `FH-0480`).
- **Per-Surface Structural Icing (`game/src/icing-physics.js`)**: Independent ice accumulation on `L-WING`, `R-WING`, `TAIL`, `COWL`, and `GLASS` inside supercooled freezing fronts. Ice cuts lift by up to 34%, raises drag by up to +50%, increases **live stall speed** by +15–22 KT, degrades cowling thrust, and creates asymmetric wing-drop roll torque.
- **Thermal & De-Ice Counterplay**:
  - Toggle **Pneumatic De-Ice Boots (`E`)** to pulse amber leading-edge strips, shed ice slabs, and restore stall margin (at a -10% engine bleed-air penalty and extra fuel burn).
  - Toggle **Windshield & Pitot Heat (`H`)** to melt dendritic canopy frost crystals in Cockpit view.
  - Descend into the **+3°C Warm Inversion Slot** below the freezing floor to melt structural ice naturally, or choose between `[1] Push Glacier Port RWY 22` and `[2] Divert Fjord Reef RWY 09`.

## Play Locally
```bash
node serve.ts
```
Open `http://localhost:8080` in desktop Chrome. Zero build steps and zero network requests.

## Controls
- `W` / `S`: Throttle up / down
- `ArrowUp` / `ArrowDown`: Pitch up / down
- `ArrowLeft` / `ArrowRight`: Roll left / right
- `A` / `D`: Rudder yaw left / right
- `E`: Toggle Pneumatic De-Ice Boots
- `H`: Toggle Windshield & Pitot Heat
- `F`: Cycle flaps (`0°` / `15°` / `30°`)
- `G`: Toggle landing gear
- `B`: Toggle brakes
- `Space`: Drop 1 emergency cargo crate (or launch sortie from briefing)
- `1` / `2`: Tactical decision (`1` Push Glacier Port RWY 22 · `2` Divert Fjord Reef RWY 09)
- `C`: Toggle Chase / Cockpit view
- `P` / `Esc`: Pause / resume
- `R`: Restart current sortie
- `M`: Mute / unmute procedural WebAudio
- `Mouse`: Hold left button and drag to steer smoothly

## Build Deterministic Dossier
```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License
MIT License. See [LICENSE](LICENSE).
