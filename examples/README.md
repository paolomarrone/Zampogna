# Ciaramella examples

Run `npm ci` at the repository root, then run the command in each example's
directory. Start with the [amp](basic/amp) or play the [saw](synth/saw)
without a microphone.

| | Examples |
| --- | --- |
| Basics | [Gain](basic/amp) · [Stereo balance](basic/stereo_amp) · [Sample and hold](basic/sample_hold) |
| Filters | [Three-band EQ](filters/eq3) · [Regalia EQ](filters/regalia) |
| Synthesis | [Saw](synth/saw) · [Simple lead](brickworks/synth_simple) · [Mono bass](brickworks/synth_mono) |
| Effects | [Phaser](brickworks/fx_phaser) · [Cabinet](brickworks/fx_cab) · [EQ](brickworks/fx_eq_3band) · [Compressor](brickworks/fx_comp) · [Noise gate](brickworks/fx_noise_gate) |
| Plugins and apps | [Tibia](tibia) · Perone, LV2, VST3, WebAudio, CLI, Android, iOS and Daisy Seed |
| Wave digital filters | [Nine circuits and physical models](wdf) · [wdf_compiler benchmarks](wdf_comp) |

For a `js` build, serve `build/js` locally and open [main.html](http://127.0.0.1:8000/main.html).

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/js
```

Run `npm run plot:impulse` from the repository root for impulse responses in `build/plots/`.
