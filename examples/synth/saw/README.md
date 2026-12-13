# Sawtooth oscillator

Raise `frequency` and switch `antialias` above 0.5 to hear the PolyBLEP
correction. Both waveforms share the same phase. Turning `enable` off
freezes it.

```sh
node ../../../src/zampogna-cli.js -t js -i saw -c enable,frequency,antialias \
    -V enable=0,frequency=0.35,antialias=1 saw.crm
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/js
```

Open [main.html](http://127.0.0.1:8000/main.html), click **Start** and raise `enable` above 0.5.
