# Simple synth

`synth_simple` runs a variable-width PolyBLEP pulse through a resonant lowpass
and a linear ADSR. Portamento sets the time to cover 90% of a pitch change.

The browser patch `simple_lead` maps `key` to MIDI notes 36–84 and `tone` to 300 Hz–15 kHz.

```sh
node ../../../src/zampogna-cli.js -t js -i simple_lead -c key,gate,tone \
    -V key=0.5,gate=0.5,tone=0.5 synth_simple.crm
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/js
```

Open [main.html](http://127.0.0.1:8000/main.html), click **Start** and raise `gate` above 0.5.

[Orastron Brickworks · synth_simple](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples/synth_simple)
