# Ciaramella / Brickworks

Compare 23 [Ciaramella blocks](../../lib) with the original C headers from
[Orastron's Brickworks](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/include).

Run `node compare.js` here after installing Zampogna's dependencies. The first run
fetches the pinned revision with Git. Set `CC` to choose a C99 compiler.

Open [listen.html](listen.html) in a browser. Select an output and switch between
the input, Ciaramella, Brickworks and their difference. The WAVs use the same
level throughout. See `build/results.csv` for peak absolute errors and relative
RMS errors in dB, computed as `20 log10(rms(crm − bw) / rms(bw))`.

Both implementations start from rest and process identical 128-sample buffers
at 48 kHz. Each run lasts four seconds. The inputs are a unit impulse, a 30 Hz
to 18 kHz logarithmic sweep, seeded noise bursts and a synthetic plucked melody.
For two-input blocks, the second signal is a copy delayed by 173 samples and
scaled by −0.75. [compare.js](compare.js) lists the parameters.

## Plucked melody

| Output | Relative RMS error |
| --- | ---: |
| SVF highpass, 1.2 kHz, Q = 1.25 | −41.8 dB |
| Same filter with `bw_tanf` in the generated C | −115.4 dB |
| Gain step, immediate in Ciaramella | −16.5 dB |
| Same step with `one_pole` in Ciaramella | −57.1 dB |

The second SVF run uses the equivalent of `-B tan=bw_tanf -H bw_math.h`.

The gain steps from 0.25 to 1 at 2.04 s. Both runs use the
[50 ms Brickworks default](https://www.orastron.com/algorithms/bw_gain).
Only the second Ciaramella run applies [explicit smoothing](compare.crm).
