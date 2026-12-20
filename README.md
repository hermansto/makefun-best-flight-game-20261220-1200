# Vespera Nightwing

Offline midnight flight simulator over a lit volcanic archipelago for the make.fun bounty [best-flight-game-20261220-1200](https://make.fun/c/best-flight-game-20261220-1200).

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/hermansto/makefun-best-flight-game-20261220-1200/rank.svg)](https://make.fun/c/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/hermansto/makefun-best-flight-game-20261220-1200/reward.svg)](https://make.fun/c/best-flight-game-20261220-1200)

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
- `G`: Toggle landing gear
- `B`: Toggle brakes
- `C`: Toggle chase / cockpit camera
- `P` or `Esc`: Pause / resume
- `R`: Restart sortie
- `M`: Toggle procedural audio
- `1` / `2`: Switch mission (Night Mail Circuit / Caldera Low-Level Run)

## Build deterministic output

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT License. See [LICENSE](LICENSE).
