# Safari Hunt

Drive the tracks of the Mara Reserve, photograph 17 species or head out on a hunt. The game runs in a WebGL 2 browser on desktop and mobile. The HTML, modules, Three.js library, textures and models are served from `docs/`. There is no runtime package installation or build step.

![The title screen with a close-up of a lion](review/title.jpg)

**A Day in the Bush** plays behind the menu while the reserve loads. The menu starts muted. Tap **Unmute** (the speaker on phones) to hear the soundtrack at the current point, or choose **View film** (the expand icon) to watch from the beginning with sound. An explicit mute is remembered when you expand. Tap the picture or press Escape to return.

The film pairs an original orchestral score with [wildlife recordings and sound effects](docs/credits.html#soundtrack). Film audio stops when you start playing. Game volume is separate. Reduced motion and supported data-saving preferences start on the poster. Press Play to opt in.

## Play with a friend

[Open Safari Hunt](https://safari-hunt-mara-duo.bberryhill408.chatgpt.site). Choose **Play together → Create room → Copy link**, send the invitation to one friend, then choose **Enter reserve**. Your friend opens that exact link and taps **Join safari**. Keep the host game open. The host can also press Esc and choose **Copy invite link** during play. Anyone with the invitation can take the second seat while it is free.

Each player has a truck and a blue marker for their partner. Wildlife, hits, time and weather are shared. Points and journals are individual. Shared hunts leave the solo checkpoint intact and have no raids, player damage or team score. The host runs the wildlife simulation, so pausing or backgrounding the host can stop the animals. Use **Pause → Leave safari** to end a session. A room expires after two minutes without host updates. A disconnected guest's seat is released after 30 seconds.

[Compare the phone views](review/graphics/iphone.md) or [see the desktop comparison](review/graphics/README.md). On phones, Auto starts on Medium with a compact reflection of the riverbank. It keeps the image sharp at a steady 30 fps. Sustained drops below 27 fps reduce resolution first, then scenery detail. High and Ultra use larger reflections.

## Play locally

For two players, run `node tools/duo.mjs` with Node 24. The local server uses an in-memory SQLite database on port 8090. For another device on a trusted local network, run `HOST=0.0.0.0 node tools/duo.mjs`. On a static-only host, use the hosted game link above for shared rooms. The public deployment routes `/api/rooms` to `server/rooms.js` with a D1 binding named `DB` and the migration in `drizzle/`.

For solo play, start a static server from the repository root.

```sh
python3 tools/serve.py
```

Open [localhost:8090](http://127.0.0.1:8090/). For a phone on a trusted local network, use `python3 tools/serve.py --bind 0.0.0.0` and open the computer's LAN address on port 8090 in Safari. The local server supports byte ranges for iOS video playback. The existing Netlify configuration publishes only `docs/`. Keep the asset paths and [credits](docs/credits.html) together when hosting elsewhere.

## Pick a route

- **Ridge Run** starts in the truck. The clock starts when you move. Drive between the gold flags, use the pale flags to anticipate the next turn and follow the arrow if you miss a gate. Cross all 18 gates to set a local best. Restart from the pause menu to compare splits.
- **Explorer** replaces hunting with photography and removes enemy attacks. Try the binoculars near a herd, then use the camera when the species name appears. The journal keeps your latest photograph of each species. Select a thumbnail to download it.
- **Safari** adds tracking, hunting and poacher raids. Crouch near prints to identify their direction and age. Your first raid follows seven successful hunts. You can switch weapons during the raid. Losing all health ends that expedition.

Safari and Explorer share a checkpoint. The game saves it every five seconds and on pause. Continue restores the expedition, positions, score, journal, health, ammunition for both hunting weapons and time of day. The truck resumes at rest, wildlife positions can change and unfinished raids restart. Ridge Run has independent records. Photos, settings and records stay in the current browser's local storage on this site.

![Ridge Run with landscape touch controls](review/ridge-run.jpg)

## Controls

| Action | Desktop | Touch, default layout |
| --- | --- | --- |
| Walk or sprint | WASD or arrows. Hold either Shift, or double-tap W or ↑ and hold the second press to sprint. | Drag on the left. Push the stick to the rim to run and ease back to walk. |
| Look | Move the mouse or slide one finger on the trackpad to turn 360° | Swipe on the right |
| Aim, shoot or take a photo | Space toggles the sight. Hold right-click for momentary aim. Left-click to fire or take a photo at the center dot. | Drag from the sight to aim. Tap Fire or drag it and release to shoot. |
| Zoom, binoculars | Spread or pinch on the trackpad, or scroll the wheel while aiming. B toggles binoculars. | Pinch in the rifle scope or tap + / −. Tap the binoculars icon for binoculars. |
| Crouch, reload, switch shoulder | C or Ctrl, R, Q | Crouch and reload buttons |
| Enter or exit a stopped truck | E | Drive or Get out |
| Accelerate, steer, brake | W, A/D, S or the corresponding arrows | Gas, slide the steering control, Brake |
| Reverse | Keep holding S after stopping | Keep holding Brake after stopping |
| Handbrake | Space | Brake icon above the pedals |
| Chase camera, recenter | V, X | Camera, center sight |
| Recover truck | T | Pause → Recover truck |
| Raid weapons | F or 1/2 | Weapon button |
| Map, pause and journal | M, Esc or J | Tap the minimap, pause or book |

You carry a .500 Magnum. Raising the sight switches to a Marlin .45-70 lever action with a 1×–35× scope that starts at 3×. Lowering it brings back the revolver. Each keeps its own ammunition and reload timer. The AR-15 sight runs from 1.5× to 3× and binoculars reach 10×. Each remembers its last setting for the expedition. The dot turns red over a target. Crouching steadies the view after a shot.

On a computer, start or resume to capture the mouse. Esc pauses and releases it. If the browser blocks capture, move to the left or right edge to keep turning and pull back to stop. In the truck, tap a steering key for a small correction or hold it to reach full steering. Settings lets you adjust look speed, aiming speed and steering response separately. To use the earlier point-and-click controls, enable **Free cursor aim** and drag with the middle button to look around.

On a phone, tap the sight or start dragging from it. The center dot stays fixed as you turn the rifle. Keep your movement thumb on the stick and use the rest of the view to aim.

- Spread two fingers on the scope to zoom in. Pinch together to widen the view. Lifting one finger lets the other resume aiming. A pinch that starts on Fire cancels that shot.
- Nudge the dot with a short drag. To track a moving animal, drag in its direction and hold. Ease your thumb toward its starting point to slow down. Diagonal drags follow slopes. Pull farther for a continuous 360° turn, even at 35×. Lift your thumb or return it to the starting point to stop.
- To take a shot, tap Fire or drag from it and release.

**Settings → Touch aim assist** gives a brief nudge toward a visible target when you raise the sight. Move your thumb to take over. Use **Aiming speed** to adjust precision independently of free look.

The map pauses play. Drag to pan, tap to place a waypoint, and use Locate to find the truck or ranger. The field guide lists current key bindings and standard gamepad controls. Settings include remapping, mirrored touch controls, button size, steering response, camera motion, sound and graphics. During play, pause and use Settings → Set time of day to try a night drive.

## Testing

Use Node 24 for the simulation tests. The browser tests also need Playwright and a running local server. The following commands keep the test dependencies outside the game.

```sh
for file in docs/js/*.js tests/*.cjs tools/*.mjs; do node --check "$file" || exit 1; done
for suite in tests/*.mjs; do node "$suite" || exit 1; done

tools_dir=$(mktemp -d)
npm install --prefix "$tools_dir" playwright
"$tools_dir/node_modules/.bin/playwright" install chromium webkit
export NODE_PATH="$tools_dir/node_modules"
node tests/cinema.cjs
node tests/controls.cjs
node tests/tracking.cjs
node tests/distance.cjs
node tests/duo.cjs
node tests/expedition.cjs
node tests/expedition.cjs --webkit
```

Set `GAME_URL` to change the local server URL. Use `CHROMIUM_PATH` or `WEBKIT_PATH` to override Playwright's browser executables. The cinema test checks the opening independently of the 3D engine. The other browser tests load `?debug&manual` to advance fixed ticks and render selected frames. The normal game uses requestAnimationFrame. See the [test notes and device checklist](review/README.md).

The two-client test starts its own server and checks the invitation, movement, shared animals, a guest hit, vehicles, departure and solo checkpoint isolation. `node tests/views.cjs` captures desktop views to a temporary directory. `node tests/mobile-views.cjs` records the WebKit touch layout on Auto, and `--low` checks the fallback manually.

## Where to tune the game

- `stride.js` links the foot positions and landing sounds to ground distance. `movement.js` controls acceleration, stance and sprint speed. The [operator comparison](review/README.md#operator-and-sprint) shows the character and the controls.
- `operator-kit.js` builds the equipment on the original skeleton. `ranger.js` fits the uniform, gear and backpack and shades them with the fabric atlas. After changing those meshes, run `node tools/bake-operator.mjs` to regenerate `docs/assets/operator-ao.bin`.
- `simulation.js` runs physics at 60 Hz with bounded catch-up and interpolated render transforms. `chassis.js` handles tyre contact, grip, braking, steering and suspension. `vehicle.js` handles the truck's visual effects. Body lean is limited to keep the truck recoverable.
- `terrain.js` supplies shared road paths, elevations and surface types for driving, wildlife, the map and the timed route. `world.js`, `materials.js`, `landmarks.js` and `atmosphere.js` build and light the reserve.
- `optics.js` picks up to four high-detail animals in the local camera view. `portrait-worker.js` builds a shared curved mesh for each packed species. The normal close mesh remains available while it loads. `wildlife-rig.js` adds secondary joints and `coat.js` shades fur and skin. After replacing a packed animal, run `node tools/bake-occlusion.mjs` and commit the regenerated `docs/assets/occlusion.bin`.
- `controls.js` collects input. `preferences.js` validates local settings. `camera.js` controls tracking, and `sight.js` checks cover from the current camera.
- `main.js` connects the modes and frame loop. `expedition.js` manages checkpoints, `trial.js` manages gates and splits, and `atlas.js` and `minimap.js` handle navigation.
