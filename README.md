# Wave Run GP

**Wave Run GP** is a Wave Race 64-inspired 3D jet ski racing game built with **React 19**, **Three.js**, **Rapier3D (`@dimforge/rapier3d-compat`)**, **Web Audio**, **Express + WebSockets**, and **Firebase**.

## Features

- **Shared Gerstner Wave + Rapier3D Physics:** A single 4-component Gerstner wave spectrum drives both the GPU ocean shader and Rapier3D dynamic hull buoyancy, ramp launches, buoy deflections, course barrier bounces, and rival collisions.
- **11 Distinct Circuits Across 3 Series:**
  - **Circuit 1 · Pacific Cup:** Dolphin Cove, Drake Marina, Glacier Bay, Typhoon Atoll
  - **Circuit 2 · World Tour Series:** Amazon Rapids, Venice Grand Canal, Prism Tideway, Aegean Caldera
  - **Circuit 3 · Horizon Frontiers:** Kyoto Lantern Bay, Red Sea Coral Canyon, Bioluminescent Trench
- **Adjustable Difficulty & Open-Water Recovery:** Choose `Rookie`, `Pro`, or `Champion` difficulty across every circuit with smooth ramp launches and open-water return currents that never trap craft outside bounds.
- **Freestyle Stunt Arena:** Open-water lagoon with kickers, mega-ramps, zero lap timers, live trick combo scoring, and rapid boost recharge.
- **Watercraft Garage:** Customize hull geometry, livery decals, colors, number plate, and engine/handling/stability tuning in an interactive 3D showroom.
- **Cross-Platform Controls:**
  - **PC Keyboard:** `WASD` / Arrow Keys, `Space` Boost & Mid-Air Stunts, `Shift` Wave Tuck, `Q` Wave Launch, `C` Camera, `M` Mute, `Esc` Pause
  - **PC Controller (Gamepad API):** Left Stick Steer, `RT`/`A` Gas, `LT`/`B` Brake, `RB`/`X`/`Y` Boost & Stunts, `LB` Tuck, `Back`/`R3` Camera, `Start` Pause, Dual-Rumble Haptics
  - **Mobile / Tablet Touch:** Landscape-optimized HUD, Auto-Gas toggle, simultaneous multi-touch Gas + Boost ergonomics, continuous analog Slide Steer, and dedicated Brake/Tuck controls
- **Player Options:** Control schemes, Auto-Gas, steering sensitivity, default camera, HUD scale & opacity, independent Master / SFX / Music volumes, and Low / Medium / High graphics quality.
- **Live Multiplayer & Online Tournaments:** Real-time WebSocket rooms with synchronized wave epochs, plus persistent leaderboards, Time Trial ghost replays, and verified Admin access.

## Development

```bash
npm install --legacy-peer-deps
npm run dev       # Start Express + Vite + WebSocket server on http://localhost:3000
npm run lint      # TypeScript type-check (tsc --noEmit)
npm run build     # Production client bundle
npm run test:e2e  # Run Playwright automated smoke & layout QA suite
```
