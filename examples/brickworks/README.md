# Brickworks examples

Independent Ciaramella reimplementations of selected examples from
[Orastron's Brickworks](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples).

## Synths

[Simple lead](synth_simple) · [Mono bass](synth_mono)

Run the commands in either directory, open [main.html](http://127.0.0.1:8000/main.html)
and click **Start**. Move `gate` above halfway to play. Change `key` with
the gate open for legato.

The full synths take MIDI note numbers and a 0/1 gate. The host selects the
note and splits buffers at events. Keep the last note during release.
Times are in ms, frequencies in Hz and levels in percent.

## Effects

[Phaser](fx_phaser) · [Cabinet](fx_cab) · [Three-band EQ](fx_eq_3band) · [Compressor](fx_comp) · [Noise gate](fx_noise_gate)

Use `-V` to initialize the smoothed controls at their starting values.

```sh
node ../../src/zampogna-cli.js -t C -i fx_phaser -c rate,amount,center \
    -V rate=1,amount=2,center=1000 fx_phaser/fx_phaser.crm
```
