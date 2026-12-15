# Ciaramella examples

Run `npm ci` at the repository root, then follow the README in each example's
directory. The [sawtooth oscillator](synth/saw) plays in the browser without
a microphone.

| | Examples |
| --- | --- |
| Basics | [Gain](basic/amp) · [Stereo balance](basic/stereo_amp) · [Sample and hold](basic/sample_hold) |
| Filters | [Three-band EQ](filters/eq3) · [Regalia EQ](filters/regalia) |
| Synthesis | [Saw](synth/saw) · [Simple lead](brickworks/synth_simple) · [Mono bass](brickworks/synth_mono) |
| Effects | [Phaser](brickworks/fx_phaser) · [Cabinet](brickworks/fx_cab) · [EQ](brickworks/fx_eq_3band) · [Compressor](brickworks/fx_comp) · [Noise gate](brickworks/fx_noise_gate) |
| Plugins and apps | [Build with Tibia](tibia) |
| Wave digital filters | [Circuits and physical models](wdf) · [wdf_compiler benchmarks](wdf_comp) |

Run `npm run plot:impulse` from the repository root to plot impulse responses
in `build/plots/`.
