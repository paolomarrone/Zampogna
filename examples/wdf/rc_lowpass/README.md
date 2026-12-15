# RC lowpass

Voltage across the capacitor, with inverted polarity. The analog cutoff
spans 0.1–0.4 times the sample rate. Use `-i rc_lowpass3` to cascade three stages.

```sh
node ../../../src/zampogna-cli.js -t js -i rc_lowpass -c cutoff -V cutoff=0.5 rc_lowpass.crm
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/js
```

Open [main.html](http://127.0.0.1:8000/main.html), click **Start** and allow microphone access.

[wave digital elements](https://www.dsprelated.com/freebooks/pasp/Physical_Derivation_Wave_Digital.html) · [series adaptor](https://www.dsprelated.com/freebooks/pasp/General_Series_Adaptor_Force.html)
