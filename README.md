# Rotor Rescue

An original 2.5D side-scrolling helicopter rescue browser game built with **Vite**, **TypeScript**, **Three.js**, and the **Web Audio API**.

## Features

- **Cel-Shaded 2.5D Rendering**: Realistically proportioned 3D models lit with stepped 3/4-band anime toon shading, Fresnel rim light, crisp inverted-hull ink outlines, subtle bloom on explosions/muzzle flashes, per-level color grading, and far-layer softening.
- **4 Distinct Theaters**:
  1. **Desert Canyon** — Red-rock mesas, dust downwash, armored tanks and anti-air jeeps.
  2. **Mountain Valley (Snow)** — Alpine snowfall, snow spray downwash, interceptor jets making strafing passes.
  3. **Coastal City at Night** — Harbor skyline, animated ocean waves, sweeping searchlights, attack drones.
  4. **Jungle River** — Monsoon rain, swaying foliage, combined-arms air defense.
- **Full Rescue Loop**: Breach 4 prison compounds per zone (12–16 hostages each), touch down gently (hard landings damage the chopper and endanger hostages), board up to 16 hostages one by one, and airlift them back to home base. Saved, lost, and killed counts are tracked separately.
- **Procedural Web Audio**: Rotor thump, turbine whine, autocannon bursts, explosions, and rescue chimes synthesized live with no external audio files.
- **Adaptive Performance**: Low / Med / High quality settings for smooth frame rates on desktop and mobile viewports.

## Controls

| Action | Keyboard | Gamepad | Touch (Mobile) |
| --- | --- | --- | --- |
| Fly | `WASD` or Arrow Keys | Left Stick / D-Pad | Left Virtual Thumbstick |
| Fire Autocannon | `Space` | `A` / `X` / `RT` | `FIRE` Button |
| Rotate Facing (Left / Front / Right) | `Q` / `E` | `LB` / `RB` | `⟲ Q` / `E ⟳` Buttons |
| Pause / Settings | `P` or `Esc` | `Start` | `☰` Button |
| Mute Audio | `M` | — | `🔊` Button |

- Facing **Left** or **Right** fires horizontally.
- Facing **Front** (toward camera) fires downward at ground targets.

## Running Locally

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Module Structure

- `src/toon.ts` — Stepped toon shading, Fresnel rim light, inverted-hull ink outlines, and post-processing pipeline.
- `src/player.ts` — Detailed rescue helicopter model, 2.5D flight physics, landing skids, sliding cabin door, and rotor downwash.
- `src/hostages.ts` — Prison compounds, home base, articulated hostages, running/waving/boarding/celebrating animations.
- `src/enemies.ts` — Tanks, anti-air jeeps, jet fighters with contrails, and attack drones with smoke-trailed missiles.
- `src/effects.ts` — Multi-stage explosions, shell casings, downwash spray, smoke, and proximity camera shake.
- `src/levels.ts` — Four biome environments, 4+ parallax layers, drifting clouds, scattering birds, water waves, searchlights, and weather.
- `src/audio.ts` — Procedural Web Audio synthesizer.
- `src/input.ts` — Unified keyboard, gamepad, and multi-touch input controller.
- `src/ui.ts` — HUD, bouncy counters, title screen, debrief screen, and native settings `<dialog>`.
- `src/game.ts` — Core simulation loop, camera controller, and state machine.
