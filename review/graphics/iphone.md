# Safari Hunt on a phone screen

[Play the current build](https://safari-hunt-mara-duo.bberryhill408.chatgpt.site) · [Desktop comparison](README.md)

These captures keep the touch controls visible. Each section compares the [original game](https://github.com/berryhilljaydavis-spec/safari-hunt/tree/e4f4ccd196f2d2547ec95a3c175ac390d256a9dd), the [previous fork](https://github.com/bberryhill408/safari-hunt/tree/97dc8e40890f29fa834616925134856a134d14e4) and the revision on this branch. Tap a frame to enlarge it.

## On foot beside the track

**Original**

[![Original, on foot beside the track](touch/primary-track.jpg)](touch/primary-track.jpg)

**Previous fork**

[![Previous fork, on foot beside the track](touch/fork-track.jpg)](touch/fork-track.jpg)

**Current fork**

[![Current fork, on foot beside the track](touch/final-track.jpg)](touch/final-track.jpg)

## Across the grassland

**Original**

[![Original, across the grassland](touch/primary-field.jpg)](touch/primary-field.jpg)

**Previous fork**

[![Previous fork, across the grassland](touch/fork-field.jpg)](touch/fork-field.jpg)

**Current fork**

[![Current fork, across the grassland](touch/final-field.jpg)](touch/final-field.jpg)

## At the river

**Original**

[![Original, at the river](touch/primary-river.jpg)](touch/primary-river.jpg)

**Previous fork**

[![Previous fork, at the river](touch/fork-river.jpg)](touch/fork-river.jpg)

**Current fork**

[![Current fork, at the river](touch/final-river.jpg)](touch/final-river.jpg)

## Driving out of camp

**Original**

[![Original, driving out of camp](touch/primary-drive.jpg)](touch/primary-drive.jpg)

**Previous fork**

[![Previous fork, driving out of camp](touch/fork-drive.jpg)](touch/fork-drive.jpg)

**Current fork**

[![Current fork, driving out of camp](touch/final-drive.jpg)](touch/final-drive.jpg)

## Morning at camp

**Original**

[![Original, morning at camp](touch/primary-camp.jpg)](touch/primary-camp.jpg)

**Previous fork**

[![Previous fork, morning at camp](touch/fork-camp.jpg)](touch/fork-camp.jpg)

**Current fork**

[![Current fork, morning at camp](touch/final-camp.jpg)](touch/final-camp.jpg)

## How to reproduce the comparison

Serve each revision locally with byte-range support for iOS video. The fork includes `python3 tools/serve.py`. From the current checkout, set `GAME_URL` to that server and run `node tests/mobile-views.cjs` with Playwright installed. Add `--primary` for the original game's debug API. The script writes screenshots to a temporary directory.

All three runs use WebKit with software WebGL, an 844 × 390 landscape viewport, a device pixel ratio of 2 and a fresh profile. The game chooses its starting graphics settings. At that size, the original draws at 1688 pixels wide, the previous fork at 1181 and the current fork at 1477. The screenshots use CSS pixels to show the layout at phone size. Time advances in fixed 1/60 second increments, so these views cannot establish a sustained frame rate or battery life on an iPhone.

The track, field and river use matching camera poses relative to the ground. The zebra and elephant were positioned for comparison. Other wildlife moves independently in each game. Camp uses the game's own starting camera, time and lighting. The driving view uses each game's chase camera after 2.5 simulated seconds of throttle. The trucks start in different places and travel different distances.
