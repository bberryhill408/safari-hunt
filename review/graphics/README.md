# Safari Hunt • visual review

The fork and [the original](https://github.com/berryhilljaydavis-spec/safari-hunt/tree/e4f4ccd196f2d2547ec95a3c175ac390d256a9dd) diverged at `6fb26fb`. The original has since added a new grass system, a higher-detail sky, coat shading, water and a film pass. Comparing the fork to the old reference understated the gap, especially at the river.

These are screenshots from the games. Click any frame for full resolution. The first row shows the original at `e4f4ccd`, the second shows this branch before the graphics pass, and the third shows the new build. The second row already includes the new player equipment.

| | Camp | Track | River |
|---|---|---|---|
| Original | [![Original camp](primary-camp.jpg)](primary-camp.jpg) | [![Original zebra](primary-zebra.jpg)](primary-zebra.jpg) | [![Original river](primary-elephant.jpg)](primary-elephant.jpg) |
| Earlier fork | [![Earlier camp](before-camp.jpg)](before-camp.jpg) | [![Earlier zebra](before-zebra.jpg)](before-zebra.jpg) | [![Earlier river](before-elephant.jpg)](before-elephant.jpg) |
| New fork | [![New camp](new-camp.jpg)](new-camp.jpg) | [![New zebra](new-zebra.jpg)](new-zebra.jpg) | [![New river](new-elephant.jpg)](new-elephant.jpg) |

## What changed

**River.** The earlier fork painted large blue areas over the water. The original already had smaller ripples and a more plausible color. In the new fork, check the elephant's reflection and the two tree crowns. High and Ultra render the far bank through a second, mirrored camera near the water. Short waves break up those reflections, with a shallower sand color near the edge.

**Track.** The original had finer grass and a more convincing sky. The new fork has two layers of grass, seed heads, tree shadows, a cloud panorama from Kloofendal in South Africa and haze over the distant hills. The pack, sling, rifle and hide have additional surface detail. The original's vegetation still looks especially continuous on the distant slopes. Check the new grass for gaps and visible transitions while driving.

**Camp.** The first fork image had hard silhouettes, a dim pickup and flat canvas. Look at the new tent seams, the sag between ties, dust on the doors, pebbles, buckles and suspended pot. The daylight now crosses the track from the side. The lighting still changes over time and responds to rain and fog.

## Phone layout

| Walking | Driving |
|---|---|
| ![WebKit walking controls](mobile-camp.jpg) | ![WebKit driving controls](mobile-truck.jpg) |

Auto starts on Medium for touch screens. Low and Medium draw the scene directly and use sky reflections. High and Ultra add reflected geometry near the river. On compatible desktop browsers they also add contact shading, moving cloud shadows, light scatter and highlight diffusion. WebKit uses direct tone mapping at every level to avoid dark patches in tree canopies.

## Capture method

The three desktop views used Chromium with software WebGL, a 1100 × 650 viewport and a fresh profile on each run. Camp shows each game's own spawn, HUD and time of day. The track and river use matching camera coordinates relative to the ground, 54° and 35° vertical fields of view, staged animals and hidden controls. The fork uses 11 a.m. for both staged views. The original uses its daytime lighting. Terrain, background herds and shadows can differ. All shots use starting quality before adaptive performance changes.

Run `node tests/views.cjs` with Playwright installed and `GAME_URL` pointing to a local game root. The script prints a new output folder. To repeat the original comparison, serve that revision separately, point `GAME_URL` at it and add `--primary`. The WebKit shots above use an 844 × 390 touch viewport. These captures establish appearance only. Sustained frame rates, battery use and thumb comfort still need a physical iPhone playtest.
