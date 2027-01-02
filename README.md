# VOIDLINE — Reactor Yard FPS

A complete browser FPS: five waves, two weapons and a boss in a neon-industrial arena. Every 3D model — the yard, weapons, enemies and pickups — is built procedurally with Blender Python and exported as GLB for Three.js.

![VOIDLINE gameplay](docs/screenshots/gameplay.png)

## Simple step-by-step guide (no coding needed)

This game needs two free programs: **Blender** makes the 3D models, and **Node.js** runs the game preview in your web browser. A *terminal* (also called Command Prompt on Windows) is a text window where you type commands. Open it as described below and type each command, then press Enter.

All 3D models are already built and included in this folder. You only need Blender if you want to change the models. You need Node.js to play the game.

### 1. Install Blender

1. Go to [blender.org/download](https://www.blender.org/download/) and download **Blender 4.5 LTS** for Windows, macOS or Linux.
2. Open the downloaded file and install Blender with the default options.
3. Check that Blender works. Open a terminal and run the command for your system:

   **Windows** (Command Prompt):
   ```bat
   "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" --version
   ```
   **macOS** (Terminal):
   ```bash
   /Applications/Blender.app/Contents/MacOS/Blender --version
   ```
   **Linux** (Terminal):
   ```bash
   blender --version
   ```

   Blender prints its version number. If you see an error (for example "not found"), Blender is installed in a different folder or has a different version folder name. Find `blender.exe` on Windows or the `Blender` app on macOS, and use that path in the next step.

### 2. Run the asset build script

This step rebuilds the model files from the Blender scripts. It takes about 5–10 seconds. Skip it if you are happy with the models that are already here.

1. Open a terminal **in the game folder**. One easy way:
   - **Windows:** open the game folder in File Explorer, click the address bar at the top, type `cmd`, and press Enter.
   - **macOS:** open Terminal, type `cd ` (with a space), drag the game folder into the Terminal window, and press Enter.
   - **Linux:** open a terminal in the game folder.
2. Type the command for your system and press Enter:

   **Windows:**
   ```bat
   "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" -b --python blender/build_assets.py
   ```
   **macOS:**
   ```bash
   /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/build_assets.py
   ```
   **Linux:**
   ```bash
   blender -b --python blender/build_assets.py
   ```

3. Wait until the text stops. The new models are now in `public/models`, and the file `blender/voidline_assets.blend` is updated.
4. Optional: to look at all the models in Blender, double-click `blender/voidline_assets.blend` (on macOS/Linux, open it from Blender with **File → Open**).

If the browser preview is already open, refresh the page after the build to see the new models.

### 3. Preview and play the game

1. Install Node.js. Go to [nodejs.org](https://nodejs.org/) and download the version marked **LTS**. Install it with the default options.
2. Open a terminal in the game folder again, as in step 2.
3. Type this command and press Enter. It downloads the helper files the game needs. You only need to do this once:
   ```bash
   npm install
   ```
4. Wait until the text stops, then type this command and press Enter:
   ```bash
   npm run dev
   ```
5. Open your web browser and go to [http://localhost:3000](http://localhost:3000). The game menu appears.
6. To stop the preview, click the terminal window and press `Ctrl` + `C`.

Notes:
- Do not double-click `index.html`. The game needs the local preview from `npm run dev` to start.
- To make a final, faster copy of the game, run `npm run build`, then `npm run preview`, and open [http://localhost:4173](http://localhost:4173).

## Play

You need a current Node.js (Vite 8 requires Node 20.19+ or 22.12+) and npm.

```bash
npm install
npm run dev
# open http://localhost:3000
```

Production build:

```bash
npm run build
npm run preview
```

The game loads no third-party runtime assets. 3D models come from `public/models/*.glb` (exported from Blender), fonts are bundled Orbitron/Rajdhani, and textures and audio are generated at runtime in the browser.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Mouse | Aim (click the arena to capture the mouse) |
| Arrow keys | Aim without mouse capture (fallback) |
| Left mouse button | Fire |
| Right mouse button | Aim down sight |
| `R` | Reload |
| `1` / `2` / `Q` | Rifle / shotgun / last weapon (mouse wheel also switches) |
| `Shift` | Sprint |
| `Space` | Jump |
| `Esc` or `P` | Pause |
| `M` | Mute / unmute audio |

Mouse look works in two modes. If pointer lock is allowed (normal desktop browser), the mouse is captured and `Esc` releases it and pauses. If pointer lock is blocked (for example inside a sandboxed iframe), the game keeps running: move the mouse over the arena to aim, or use the arrow keys. Click the arena to try capturing the mouse again.

## Objective and systems

- **Hold Sector 07 for five waves.** Clear a wave to earn bonus score and a small ammo resupply; the next wave starts after a short countdown.
- **Enemies**
  - **Stalker** — fast melee robot. Headshots deal ×1.8 damage.
  - **Spitter** — hovering ranged unit that fires plasma bolts. Headshots deal ×1.8 damage.
  - **Warden Prime** — final-wave boss. Twin cannon barrages, a ground-slam shockwave, escort drops at 66% and 33% health, and an enraged second phase below 33%. Core hits deal ×2.0 damage.
- **Weapons**
  - **VK-9 Pulse Rifle** — 32-round automatic rifle, 160 spare rounds.
  - **M12 Breacher** — 6-shell pump shotgun with 10 pellets per shot and damage falloff at range.
  - Empty weapons reload automatically; reloads are cancelled by switching weapons.
- **Chain multiplier** — kills within 5 seconds of each other raise the multiplier by ×0.15 per kill, up to ×3.00, and multiply kill score.
- **Survival** — 50 shield (recharges after 4.2 seconds without damage) and 100 integrity. Med-gel restores +32 integrity; ammo cells restock both weapons. Enemies sometimes drop pickups, and two pickups are placed in the yard at the start of each run.
- **Radar** — 21 m rotating scan showing the arena outline, obstacles, reactor, gates, pickups and hostiles.
- **Records** — personal best score, sensitivity, volume, mute state and FPS limit are stored in `localStorage`.

## Built with Blender

All 3D assets are generated in Blender 4.5 LTS from Python with `bpy`/`bmesh`; there are no imported models or downloaded meshes.

| Script | What it builds |
| --- | --- |
| `blender/vl_lib.py` | Shared material palette, bmesh primitives (boxes, cylinders, spheres, rings, text), parenting helpers, GLB export and triangle counter. |
| `blender/build_weapons.py` | `weapon_rifle.glb` — VK-9 Pulse Rifle (~6.5k tris), `weapon_shotgun.glb` — M12 Breacher (~6.3k tris). Both carry named moving parts (`Mag`, `Pump`, `ChargeHandle`) and anchors (`Muzzle`, `SightAnchor`). |
| `blender/build_enemies.py` | `enemy_stalker.glb` (7.8k tris), `enemy_spitter.glb` (4.7k tris), `enemy_juggernaut.glb` — Warden Prime (12.4k tris), `pickup_health.glb`, `pickup_ammo.glb`. Enemy parts are separate named nodes (`Torso`, `Head`, `Arm_L`, `Arm_R`, etc.) so the game animates them procedurally. |
| `blender/build_world.py` | `arena_reactor_yard.glb` (131.8k tris) — deck tiles, walls and gates with labels, reactor with animated `ReactorCore`, `ReactorRingA/B` and `ReactorBeam` nodes, pillars, crates, barriers, generators, corner towers, skyline and floor decals. Also writes the collision/spawn layout to `src/arenaLayout.js`. |
| `blender/build_assets.py` | Entry point: builds everything, exports the eight GLBs to `public/models/`, writes `src/arenaLayout.js` and saves an editable gallery scene to `blender/voidline_assets.blend`. |
| `tools/render_previews.py` | Cycles CPU preview renders of the gallery scene into `docs/renders/`. |

Rebuild every asset (Blender 4.5 LTS recommended):

```bash
blender -b --python blender/build_assets.py
# or, with Blender on PATH:
npm run assets
```

If `blender` is not on your PATH, use the full path to the Blender binary. The build script only needs Blender's bundled Python. Materials use Principled BSDF with `KHR_materials_emissive_strength`; the game lowers those emission values for its realtime bloom pass.

![Blender asset gallery](docs/blender_gallery.png)

### Model previews (Cycles renders)

| | |
| --- | --- |
| ![VK-9 Pulse Rifle](docs/renders/weapon_rifle.png) **VK-9 Pulse Rifle** | ![M12 Breacher](docs/renders/weapon_shotgun.png) **M12 Breacher** |
| ![Stalker](docs/renders/enemy_stalker.png) **Stalker** | ![Spitter](docs/renders/enemy_spitter.png) **Spitter** |
| ![Warden Prime](docs/renders/enemy_juggernaut.png) **Warden Prime** | ![Med-gel pickup](docs/renders/pickup_health.png) **Med-gel pickup** |
| ![Ammo cell pickup](docs/renders/pickup_ammo.png) **Ammo cell pickup** | ![Reactor Yard overview](docs/renders/arena_overview.png) **Reactor Yard** |

## Screens

| | |
| --- | --- |
| ![Main menu](docs/screenshots/menu.png) **Main menu** | ![Gameplay](docs/screenshots/gameplay.png) **Wave 3 firefight** |
| ![Pause](docs/screenshots/pause.png) **Pause and settings** | ![Victory](docs/screenshots/victory.png) **Victory debrief** |

## Tech

- **Rendering** — Three.js 0.188 WebGL2 renderer with ACES tone mapping, PMREM environment reflections, PCF shadow maps, MSAA, and an `EffectComposer` chain (`RenderPass → UnrealBloomPass → OutputPass`).
- **UI** — DOM/CSS HUD and screens; no UI framework. Fonts: Orbitron and Rajdhani via `@fontsource` (SIL OFL).
- **Audio** — fully procedural WebAudio: every sound effect and the 4-bar, 96 BPM industrial music loop are synthesized in `src/audio.js`. No audio files.
- **Runtime textures** — sky dome shader, stars, ringed planet, dust motes, muzzle flare, bolt glow and radar are generated in code.
- **Enemy navigation** — A* on two 1 m grids (normal and boss clearance), string-pulled paths, line-of-sight checks and local separation.
- **Low-spec / debugging** — `?lowfx=1` disables bloom and shadows; `?pr=0.3` sets the render pixel ratio.

## Project layout

```text
index.html                 page shell, HUD and screen markup
src/
  main.js                  game loop, player, weapons, waves, HUD, input, UI wiring
  weapons.js               weapon definitions, viewmodel animation, ADS, reload
  enemies.js               Stalker, Spitter and Warden Prime AI and animation
  arena.js                 collision, raycasts, line of sight, nav grids
  arenaLayout.js           generated arena layout (collision, spawn points)
  effects.js               particles, tracers, shockwaves, lights, sky, atmosphere
  audio.js                 WebAudio sound effects and music scheduler
  utils.js                 math and node helpers
  style.css                UI styling
blender/
  build_assets.py          Blender build entry point
  build_weapons.py         weapon models
  build_enemies.py         enemy and pickup models
  build_world.py           arena model + collision layout
  vl_lib.py                shared Blender helpers and materials
  voidline_assets.blend    editable gallery scene
public/models/             exported GLB models used by the game
tools/render_previews.py   Cycles preview renderer
docs/                      Blender renders and game screenshots
```

## Notes

- The game is built for desktop keyboard and mouse. Touch controls are not included.
- The preview was tested in Chromium with software WebGL. Wave flow, boss phases, pickups, weapon logic, pause/settings and victory/defeat screens were exercised; audio graph creation and all sound calls run without errors, but audio output was not listened to in the headless environment.
