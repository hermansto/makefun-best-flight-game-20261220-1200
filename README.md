# Vespera Nightwing — Ashline Courier & Nocturnal Flight Simulator

Offline nocturnal archipelago flight simulator for the make.fun bounty [best-flight-game-20261220-1200](https://make.fun/bounty/best-flight-game-20261220-1200) ([competition page](https://make.fun/c/best-flight-game-20261220-1200)).

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/hermansto/makefun-best-flight-game-20261220-1200/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/hermansto/makefun-best-flight-game-20261220-1200/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

## Highlights (v2 Revision)
- **3 Flyable Airframes**: `NW-7 Kestrel` (Twin Turboprop Cargo), `NW-9 Petrel` (STOL Island Amphib), `NX-4 Albatross` (Fast Ridge Med-Jet).
- **6 Nocturnal Sorties & 3 Weather Presets**: Moonlit Trade Wind, Vespera Ash Squall (active volcanic turbulence & engine heat hazard), and 28 kt Harbor Crosswind Gale across 3 illuminated strips (`Port Vespera RWY 09`, `Caldera Bay RWY 27`, `Beacon Reef Short Strip RWY 01`).
- **Linked Flight Systems**: Dynamic cargo mass affecting stall speed & climb, emergency ballast drop (`Space`), flaps (`F`: 0° / 15° / 30°), 5-part airframe damage (`Engine`, `L Wing`, `R Wing`, `Tail`, `Gear`), PAPI + approach strobes, 6-dial analog + turbine cockpit panel, Vespera Radar, radio calls, and real-time Tactical Decision branching (`1` Push Caldera Bay vs `2` Divert Beacon Reef).

## Play locally

```bash
node serve.ts
```

Open `http://localhost:8080` in desktop Chrome. No build step and zero network requests.

## Controls
- `W` / `S`: Throttle up / down
- `ArrowDown` / `ArrowUp`: Pitch up / down
- `ArrowLeft` / `ArrowRight`: Roll left / right
- `A` / `D`: Rudder yaw left / right
- `F`: Cycle flaps (`0°` / `15°` / `30°`)
- `G`: Toggle landing gear
- `B`: Toggle brakes
- `Space`: Drop 1 emergency cargo crate (or launch sortie from briefing)
- `1` / `2`: Tactical decision (`1` Push Caldera Bay RWY 27 · `2` Divert Beacon Reef RWY 01)
- `C`: Toggle Chase / Cockpit camera
- `P` or `Esc`: Pause / resume
- `R`: Restart sortie
- `M`: Toggle procedural WebAudio
- `Mouse`: Hold left button and drag to steer smoothly

## Build deterministic output

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License
MIT License. See [LICENSE](LICENSE).
