# Playtest notes

**[See the current graphics comparison](graphics/README.md)** for camp, wildlife, river and phone views.

## Zooming through a herd

The two adult giraffes and the calf are staged at 110, 118 and 126 metres. The camera, animal locations, weather and time of day are identical across each pair. The first row shows Chromium at 25×. The second row shows the first WebKit frame after requesting 1× from 35× on an 844 × 390 touch viewport.

| [Previous build](https://github.com/bberryhill408/safari-hunt/commit/6545d407eee60e19b2af400ec64a4bf699d008b8) | Updated scope |
| --- | --- |
| ![Two rigid necks cross at 25×](graphics/giraffes-before.jpg) | ![The heads turn independently and the scope rim hides the rest of the scene](graphics/giraffes-after.jpg) |
| ![The old lens immediately widens to 12.1× and the readout already says 1×](graphics/giraffes-reverse-before.jpg) | ![The new lens eases out to 30.3× with all three giraffes still detailed](graphics/giraffes-reverse-after.jpg) |

In this replay a jump request from 3× to 25× used to reach 5.78× in one simulation tick. It now reaches 3.46× on that tick. At [35× in WebKit](graphics/giraffes-phone.jpg), panning across the three animals keeps the same area of grass and shadows in view. The earlier build moved that area eight metres in one frame. The animals can still pass in front of one another along a shared line of sight.

Run `node tests/herd-zoom.cjs` with the game served on port 8090 and Playwright installed. Set `PC=1` for desktop Chromium, `CAPTURE=/tmp/herd` to save screenshots, or `GAME_URL` to check another build. This test sets the requested magnification directly, steps the game at 60 Hz and checks the displayed power, crosshair alignment, model detail and ground focus. The separate controls and tracking tests exercise gestures and moving animals. These are browser checks. Device frame rate and physical trackpad response still need on-device testing.

## Operator and sprint

The images below show the actual skinned character from the game. Both versions use the same studio camera and lighting to make the differences easy to see. The [WebKit landscape run](graphics/operator-play.jpg) and [portrait view](graphics/operator-phone.jpg) show the operator at gameplay scale in camp.

| Previous character | Updated operator |
| --- | --- |
| ![Hunter with the old hat and pack](graphics/ranger-before.jpg) | ![Operator from the front and back](graphics/operator.jpg) |
| ![Carrier, helmet, eye protection, radio and slung rifle](graphics/operator-close.jpg) | ![The operator in mid-stride](graphics/operator-run.jpg) |

This is a fictional contemporary operator. An [Iraq photo identified as Delta Force](https://www.americanspecialops.com/photos/delta-force/delta-force-iraq.php) informed the carrier and pouches. An [Army Special Forces photograph](https://www.americanspecialops.com/photos/special-forces/sf-cqb-stack.php) and Crye’s [carrier](https://www.cryeprecision.com/JPC-2-0) and [combat trousers](https://www.cryeprecision.com/G3-Combat-Pant) provided additional references for how fabric, webbing, headgear and knee pads fit. The art combines these references with the game’s existing weapons and character rig. The photographs remain on their original sites.

- On desktop, hold Shift while moving, or double-tap W or ↑ and hold the second press. Let go to stop.
- On a phone, push the stick to the rim until the gold RUN label appears. Ease back to walk. Try looking around with the other thumb while running.
- Raise the scope or crouch to slow down. Keep moving and lower the scope or stand to resume running. Try entering the truck and returning to foot travel.
- In a two-player game, look for a blue armband on your partner.

The phone captures use a touch viewport in WebKit with manual simulation steps and the temporary starting hint hidden. Physical iPhone frame rate and touch feel still need a device playtest.

## Wildlife through the scope

These are unedited in-game screenshots from the [previous desktop controls build](https://github.com/bberryhill408/safari-hunt/commit/abe6039c67d5840e35e210004f7822816dddfc39) and the wildlife update. Each pair uses the same animal location, zoom, weather, time of day and WebKit touch viewport (844 × 390). The test stages stationary animals on open ground and advances the simulation manually. It hides the temporary starting instructions. The captures show rendering detail. They cannot establish frame rate or battery use on a physical iPhone.

| Previous build | Wildlife update |
| --- | --- |
| ![Zebra at 35×, 124 m before](graphics/zebra124-before.jpg) | ![Zebra at 35×, 124 m after](graphics/zebra124-after.jpg) |
| ![Elephant at 30×, 173 m before](graphics/elephant174-before.jpg) | ![Elephant at 30×, 173 m after](graphics/elephant174-after.jpg) |
| ![Lion at 24×, 88 m before](graphics/lion88-before.jpg) | ![Lion at 24×, 88 m after](graphics/lion88-after.jpg) |

The [desktop view at 35×](graphics/zebra-desktop.jpg) shows the slight background blur on High in Chromium. WebKit, Low and Medium keep the single-pass view. The detailed meshes load in a worker and the scope can use up to four at a time. The [ostrich](graphics/ostrich32.jpg) uses a separate feather model with an updated neck, legs, eyes and beak.

For a movement check, pan across a herd and let an animal leave the edge of the sight. Check that the grass stays in place, then watch the idle animals for grazing pauses, breathing and tail movement. Lower the scope near the truck to check that shadows return to the player.

## A Day in the Bush

[Watch the opening film](../docs/film/reserve.mp4) or use the expand icon on the title screen. The 60-second loop uses 20 licensed clips to cover all 17 species in the game. The closing and opening frames are consecutive moments of the same lion portrait. The edit moves from sunrise and grazing animals into a closer encounter with a cheetah, then follows the herds down to water and out into the sunset.

| Landscape | Portrait |
| --- | --- |
| ![Giraffe framed on the right of the menu](film-landscape.jpg) | <img alt="Giraffe above the portrait menu" src="film-portrait.jpg" width="146"> |

The [credits](../docs/credits.html) list the filmmakers, timecodes and links to the source clips. The [Pexels License](https://www.pexels.com/license/) covers the source material. The game ships an edited, color-graded film and a matching poster. Both are served locally. The MP4 includes the stereo soundtrack so seeking, pausing and looping keep music and wildlife calls synchronized.

### Soundtrack

The opening uses an original instrumental score created with OpenAI Sound, mixed with 14 recordings and effects. [Sound credits](../docs/credits.html#soundtrack) include the authors, source links, licenses and edits. The film uses a 48 kHz AAC track. Music and ambience share the same 60-second clock as the picture.

| Point in film | Listen for |
| --- | --- |
| 0:00 | A low lion call gives way to Kruger birdsong as the sun rises. |
| 0:20 | Hand percussion and hoofbeats build into the zebra herd. |
| 0:34 | The strings recede at the river. Splashes lead into hippo calls and the leopard crossing. |
| 0:48 | Elephant rumbles and a trumpet precede the final orchestral swell. |
| 0:58 | The night ambience continues through the loop into the lion portrait. |

### Cinematography references

- For deep landscape reveals, the starting point was Dean Cundey's discussion of keeping background action legible in daylight in [American Cinematographer on Jurassic Park](https://theasc.com/article/jurassic-park-when-dinosaurs-rule-the-box-office/).
- For the transition from isolated animals to a moving herd, see [Definition on tracking shots for African Cats](https://definitionmagazine.com/features/putting-a-cineflex-on-a-tracking-vehicle/).
- For the quiet moments around the waterhole and the close portraits, see [RED's interview with the filmmakers of The Elephant Queen](https://www.reddigitalcinema.com/news/the-elephant-queen).

### Playback checks

The H.264 file is 1280 × 720 at 24 fps. Its index precedes the media data for progressive playback. On phones the crop changes with the shot. The expanded view shows the entire frame. The game stops the film when an expedition begins and skips rendering the hidden 3D scene while the menu is open. Automated tests cover muted inline playback, sound activation, explicit mute, pause, looping, expanded view, returning to the menu, reduced motion and a failed video request in Chromium and WebKit.

On an iPhone, check both orientations with Low Power Mode on and off. If Safari blocks autoplay, the Play button should start the film. Tap **View film** to restart with sound. Tap the speaker to mute, return to the menu, then expand again to confirm it stays muted. Unmute and start a drive. Check that engine noise replaces the film and that the film resumes on exit.

## Start with the truck

1. Choose **Ridge Run**. Accelerate gently and steer through the first two gates. Cross onto grass, then return to the road. Watch the surface readout and try a handbrake turn.
2. Brake to a stop. Keep holding to engage reverse. Look around, release, then accelerate forward again. Try both chase distances. Recover the truck from pause if it gets stuck.
3. Finish the lap and restart. Check the split against your best time. Pause mid-run and exit. Check that Continue still points to your previous expedition.
4. In Explorer, set a waypoint for Kingfisher Ford. Cross the water, turn around and try it again in rain. Set the time to Night and check the headlamps.
5. Stop by wildlife, exit and photograph an animal. Open the journal, save and exit, then refresh and continue. Check your album, score and truck location.

## Archived views from the first overhaul

| Original camp | Updated camp |
| --- | --- |
| ![Original truck view](before.jpg) | ![Updated truck view](camp.jpg) |

| On foot, WebKit touch viewport | Night drive, Chromium |
| --- | --- |
| ![Touch controls on foot](on-foot.jpg) | ![Truck headlights](night.jpg) |

The camp captures use a 1000 × 590 Chromium viewport. The original runs its normal frame loop. The updated capture uses manually advanced ticks and the initial desktop quality setting. The renderer reported 358 draw calls and 452,692 triangles for the original truck view and 262 calls and 317,139 triangles for the new view. Camera framing, scenery and animal placement differ. These are individual scene counts. Frame rate, battery use and sustained device performance require separate measurements.

## Rifle sight

| Phone at 3× | Same view at 35× |
| --- | --- |
| ![Initial sight at 3× with the touch hint](scope-touch-3x.jpg) | ![Pinching to 35× keeps the dot on the same zebra](scope-touch-35x.jpg) |

These WebKit captures use a touch viewport at 844 × 390 and a staged zebra 124 metres away. The test holds the animal still and advances the simulation manually. Compare the position of the red dot, the bearing and the distance above the sight. The [portrait view at 35×](scope-portrait-35x.jpg) uses the same lens framing at 390 × 844.

![The rifle scope at 4× with a zebra 28 metres away](scope.jpg)

This Chromium capture uses a staged animal position and manually advanced ticks to check the dot, readout and line of sight. To try it in Safari mode, center the crosshair on an animal and tap Space, hold the right mouse button or tap the sight. Pinch on a trackpad or touchscreen, or use the wheel or + and −. Check that the sight stays aligned, then lower it and raise it again to verify the zoom setting.

### Desktop controls

Run `node tests/controls.cjs` for the captured Chromium mouse and the WebKit fallback. The test moves the mouse through a complete turn, checks strafing, switches between Space and right-click, and exercises a turn and countersteer in the truck. It sends synthetic Ctrl-wheel and Safari gesture events for pinch, including overlapping events and a reversal at full magnification.

### Tracking moving wildlife

Run `node tests/tracking.cjs` with the game server running. WebKit and Chromium pinch to 35× and follow a zebra crossing at 13 m/s, 124 m away. The test stages the starting position and direction, then runs normal movement, collision, skeletal animation and camera input. It samples the actual mesh at render time, checks the frame between two simulation ticks and fires once. Set `SCOPE_CAPTURES` to an existing directory to save the six frames from each engine.

Run `node tests/distance.cjs` to repeat the WebKit stress test. Six 15-second runs alternate between undisturbed and fleeing herds while the camera turns and zoom changes every 1.5 seconds. Each sample measures a living animal at least 85 metres away on a single simulation tick. The test checks travel against the model’s forward direction, including sideways movement, running in place and stride speed. It also measures pan speed for a range of thumb positions at 35×.

For an on-device check, start at 3×, hold a slow diagonal pan, then pinch to 35× and lift one finger. Try following an animal with a medium pull. Ease the thumb back until the pan stops, then reverse direction. Check the same movement as a guest with a friend hosting.

## Automated coverage

- The wildlife tests exercise all 17 species, test contact with the ground on both zebra and elephant models, and replay delayed or repeated multiplayer updates. The scope tests check continuous motion and optical zoom at simulated 30, 60, 90 and 120 Hz.

- The aiming tests cover alignment, magnification, touch assist, manual override and cover. Browser tests check full turns in both directions at 35×, vertical movement, switching from a pinch to one thumb, walking during a pinch, cancelling Fire, mouse wheel zoom, swapping sights during a raid and a scoped shot against an animal model.
- The chassis tests exercise steering response, suspension, brake-to-reverse, tyre contact, handbrake slip, surface changes, collision response, recovery, and repeated driving at 30, 60, 90 and 120 Hz render schedules.
- A steering controller follows all four road paths with solid scenery, both river crossings and the 18 timed gates enabled. Other tests check sight lines, camera interpolation, weather, save validation and journal progress.
- Playwright runs keyboard and mouse input, mobile layouts, touch cancellation, simultaneous steering and gas, recovery, pause, restart and Continue. Chromium uses multi-touch input. WebKit uses taps and scripted pointer sequences for simultaneous contacts.
- The expedition checks exercise herd separation, driving, reload, raids, death, Explorer safety, weather, a real photo capture and a rendered WebGL frame. A separate WebKit smoke check ran the ordinary animation loop through start, acceleration and pause.

## On-device checks still needed

- [ ] On a Mac trackpad in Safari and Chrome, walk diagonally and turn with one finger. Tap Space and spread and pinch between 1× and 35×. Confirm that the dot stays on target and the page scale stays fixed.
- [ ] In the truck, turn through a bend while looking to one side. Stop moving the mouse and check that the chase camera settles behind you. Press Esc and resume, then try the same sequence with mouse capture blocked.

- [ ] In iPhone Safari, try both orientations with the browser bars visible and hidden. Check reachability around the home indicator and camera cutout, then mirror the layout.
- [ ] Walk with the left stick and aim with the right thumb. Pinch from 3× down to 1× and spread to 35× in portrait and landscape. The page should stay put.
- [ ] At 35×, hold a long drag sideways for a full turn in either direction. Lift and check the view stops immediately. Try a short drag with Touch aim assist turned off.
- [ ] Pinch with one finger on Fire. Lift either finger and release the other. Ammo should stay the same until the next deliberate shot.
- [ ] Steer while holding gas. Release one thumb, drag a finger off a button, rotate the device, background Safari and return. Check for stuck input, unwanted scrolling or duplicated audio.
- [ ] Turn on **Settings → Show performance**. Compare Auto and Low during a ten-minute drive through rain, river crossings and dense vegetation. Record the device, iOS version, frame times, sharpness, battery and heat.
- [ ] Verify the journal after closing and reopening Safari. Check photo downloads and resume audio after a call or screen lock.
- [ ] Try an actual standard gamepad and compare the left stick and trigger response to the keyboard and touch layouts.
