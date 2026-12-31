# Safari Hunt • desktop visual review

[Compare all three versions in the phone layout](iphone.md).

The fork and [the original](https://github.com/berryhilljaydavis-spec/safari-hunt/tree/e4f4ccd196f2d2547ec95a3c175ac390d256a9dd) diverged at `6fb26fb`. The original has since added a new grass system, a higher-detail sky, coat shading, water and a film pass. Comparing the fork to the old reference understated the gap, especially at the river.

These are screenshots from the games. Click any frame for full resolution. The first row shows the original at `e4f4ccd`, the second shows this branch before the graphics pass, and the third shows the new build. The second row already includes the new player equipment.

| | Camp | Track | River |
|---|---|---|---|
| Original | [![Original camp](primary-camp.jpg)](primary-camp.jpg) | [![Original zebra](primary-zebra.jpg)](primary-zebra.jpg) | [![Original river](primary-elephant.jpg)](primary-elephant.jpg) |
| Earlier fork | [![Earlier camp](before-camp.jpg)](before-camp.jpg) | [![Earlier zebra](before-zebra.jpg)](before-zebra.jpg) | [![Earlier river](before-elephant.jpg)](before-elephant.jpg) |
| New fork | [![New camp](new-camp.jpg)](new-camp.jpg) | [![New zebra](new-zebra.jpg)](new-zebra.jpg) | [![New river](new-elephant.jpg)](new-elephant.jpg) |

## What changed

**River.** Look for the reflections beneath the elephant and the tree crowns. The shore now transitions from wet silt to sand, reeds and clusters of shrubs. Ripples distort the bank reflected in the water.

**Track.** Individual curved leaves fill the foreground. Patches of scanned grass extend into the middle distance with seed heads, wind and colour variation. The distant hills come from a Golden Gate Highlands panorama. The sky above uses moving clouds photographed at Kloofendal. Both panoramas are from South Africa and are [credited in the game](../../docs/credits.html).

**Camp.** An acacia casts broken shadows across the clearing. A lower morning sun lights the tent folds and gear. Daylight still changes with time and weather. Continue restores the saved hour.

## Phone layout

| Walking | Driving |
|---|---|
| ![WebKit walking controls](mobile-camp.jpg) | ![WebKit driving controls](mobile-truck.jpg) |

Auto starts on Medium for touch screens. Near water, Medium reflects wildlife and the bank at 224 × 128 up to eight times per second. Low uses the sky and riverbed. High and Ultra capture a wider area at higher resolution. On compatible desktop browsers they also add screen-space contact shading, light scatter and highlight diffusion.

WebKit grades the scene directly to avoid artifacts with floating-point render targets. The direct pass includes sunlit haze, moving cloud shadows on the ground and cooler shadows. A steady 30 Hz refresh leaves the selected Auto level intact.

## Capture method

The three desktop views used Chromium with software WebGL, a 1100 × 650 viewport and a fresh profile on each run. Camp shows each game's own spawn, HUD and time of day. The track and river use matching camera coordinates relative to the ground, 54° and 35° vertical fields of view, staged animals and hidden controls. The fork uses 11 a.m. for both staged views. The original uses its daytime lighting. Terrain, background herds and shadows can differ. All shots use starting quality before adaptive performance changes.

Run `node tests/views.cjs` with Playwright installed and `GAME_URL` pointing to a local game root. The script prints a new output folder. To repeat the original comparison, serve that revision separately, point `GAME_URL` at it and add `--primary`. The WebKit shots above use an 844 × 390 touch viewport. These captures establish appearance only. Sustained frame rates, battery use and thumb comfort still need a physical iPhone playtest.
