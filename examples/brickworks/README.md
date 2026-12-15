# Brickworks examples

Independent Ciaramella reimplementations of selected examples from
[Orastron's Brickworks](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples).

## Synths

[Simple lead](synth_simple) · [Mono bass](synth_mono)

For legato in the browser, change `key` while holding `gate` above 0.5.

The full synths take MIDI note numbers and a 0/1 gate. Split buffers at
note events and keep the last note during release.
Times are in ms, frequencies in Hz and levels in percent.

## Effects

[Phaser](fx_phaser) · [Cabinet](fx_cab) · [Three-band EQ](fx_eq_3band) · [Compressor](fx_comp) · [Noise gate](fx_noise_gate)
