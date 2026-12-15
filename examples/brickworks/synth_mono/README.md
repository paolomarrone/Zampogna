# Mono synth

`synth_mono` mixes three oscillators and white or pink noise. VCO 3 and noise
modulate the other oscillators and the lowpass. Separate ADSRs drive cutoff
and amplitude.

Waveforms 1–3 select saw, pulse and triangle. Coarse tuning and `pitch_bend`
use octaves, fine tuning uses cents. `mod_wheel` runs from 0 to 1.

The browser patch `mono_bass` maps `key` to MIDI notes 24–72, `tone` to
50–800 Hz and `wheel` to vibrato.

```sh
node ../../../src/zampogna-cli.js -t js -i mono_bass -c key,gate,tone,wheel \
    -V key=0.5,gate=0.5,tone=0.5,wheel=0.5 synth_mono.crm
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/js
```

Open [main.html](http://127.0.0.1:8000/main.html), click **Start** and raise `gate` above 0.5.

[Orastron Brickworks · synth_mono](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples/synth_mono)
