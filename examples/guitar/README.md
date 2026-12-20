# Guitar

In the [guitar rig](guitar_rig.crm), select overdrive (1), distortion (2)
or fuzz (3). Set `amount` in percent and `cabinet` to 0 or 1.

The individual pedals take percentages. In `auto_wah`, set `sensitivity`
to zero to sweep `position` manually from 0 to 1.

| Example | Signal path |
| --- | --- |
| [Overdrive](fx_drive.crm) | Saturates the difference between boosted and highpassed signals. Tone sweeps 400 Hz–5 kHz. |
| [Distortion](fx_dist.crm) | A 2 kHz boost feeds a biased hard clipper and a soft saturator in series. |
| [Fuzz](fx_fuzz.crm) | Two lowpasses feed a 500 Hz boost and an asymmetric saturator. |
| [Wah and auto-wah](fx_wah.crm) | Sweep a bandpass from 400 Hz to 2 kHz with peak gain 9. |
| [Cabinet](fx_cab.crm) | Four state-variable filters shape two resonances. Cutoffs cover 50–200 Hz and 2–8 kHz. |

These examples run at the host sample rate. The [Brickworks plugins](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples)
use 2× oversampling for overdrive, distortion and fuzz.
