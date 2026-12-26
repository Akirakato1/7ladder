# 七並べ sound effects

The game and replay share `table.wav`, a mono 48 kHz, 24-bit PCM WAV. The first user gesture unlocks audio and the browser decodes the file at the device's native rate. Each entry in `regions.json` lists the start and length in milliseconds for one or more takes. Short silent gaps keep adjacent edits separate. `createCueSequence` rotates through them independently for each action.

The giver's alert layers two short wooden taps with softly decaying synthesized tones. Their attacks are 160 ms apart to match the two vibration pulses. The shared board keeps the quieter request cue.

## Recordings

- [KevinHilt, playing_cards.aif](https://freesound.org/people/KevinHilt/sounds/196541/) provides the real paper slides, shuffle, card lifts and placements.
- [taure, Board game taps and clatter.WAV](https://freesound.org/people/taure/sounds/569788/) provides the wooden taps used for buttons, alerts and soft impacts.

Both recordings are [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The source material was the 44.1 kHz high-quality previews from Freesound. The edit uses trimming, changes to playback speed, softened attacks, filtering, layering and gain adjustment. Exporting at 48 kHz preserves the mix at the replay project's rate. It cannot restore detail missing from the original previews.

Earlier prototypes used Card Game SFX Lite. Its standalone recordings stay out of the repository and the build. See [the original license](LICENSE.txt).
