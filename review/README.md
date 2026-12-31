# Playtest notes

## Start with the truck

1. Choose **Ridge Run**. Accelerate gently and steer through the first two gates. Cross onto grass, then return to the road. Watch the surface readout and try a handbrake turn.
2. Brake to a stop. Keep holding to engage reverse. Look around, release, then accelerate forward again. Try both chase distances. Recover the truck from pause if it gets stuck.
3. Finish the lap and restart. Check the split against your best time. Pause mid-run and exit. Check that Continue still points to your previous expedition.
4. In Explorer, set a waypoint for Kingfisher Ford. Cross the water, turn around and try it again in rain. Set the time to Night and check the headlamps.
5. Stop by wildlife, exit and photograph an animal. Open the journal, save and exit, then refresh and continue. Check your album, score and truck location.

## Captured views

| Original camp | Updated camp |
| --- | --- |
| ![Original truck view](before.jpg) | ![Updated truck view](camp.jpg) |

| On foot, WebKit touch viewport | Night drive, Chromium |
| --- | --- |
| ![Touch controls on foot](on-foot.jpg) | ![Truck headlights](night.jpg) |

The camp captures use a 1000 × 590 Chromium viewport. The original runs its normal frame loop. The updated capture uses manually advanced ticks and the initial desktop quality setting. The renderer reported 358 draw calls and 452,692 triangles for the original truck view and 262 calls and 317,139 triangles for the new view. Camera framing, scenery and animal placement differ. These are individual scene counts. Frame rate, battery use and sustained device performance require separate measurements.

## Automated coverage

- The chassis tests exercise steering response, suspension, brake-to-reverse, tyre contact, handbrake slip, surface changes, collision response, recovery, and repeated driving at 30, 60, 90 and 120 Hz render schedules.
- A steering controller follows all four road paths with solid scenery, both river crossings and the 18 timed gates enabled. Other tests check sight lines, camera interpolation, weather, save validation and journal progress.
- Playwright runs keyboard and mouse input, mobile layouts, touch cancellation, simultaneous steering and gas, recovery, pause, restart and Continue. Chromium uses multi-touch input. WebKit uses taps and scripted pointer sequences for simultaneous contacts.
- The expedition checks exercise herd separation, driving, reload, raids, death, Explorer safety, weather, a real photo capture and a rendered WebGL frame. A separate WebKit smoke check ran the ordinary animation loop through start, acceleration and pause.

## On-device checks still needed

- [ ] In iPhone Safari, try both orientations with the browser bars visible and hidden. Check reachability around the home indicator and camera cutout, then mirror the layout.
- [ ] Steer while holding gas. Release one thumb, drag a finger off a button, rotate the device, background Safari and return. Check for stuck input, unwanted scrolling or duplicated audio.
- [ ] Turn on **Settings → Show performance**. Compare Auto and Low during a ten-minute drive through rain, river crossings and dense vegetation. Record the device, iOS version, frame times, sharpness, battery and heat.
- [ ] Verify the journal after closing and reopening Safari. Check photo downloads and resume audio after a call or screen lock.
- [ ] Try an actual standard gamepad and compare the left stick and trigger response to the keyboard and touch layouts.
