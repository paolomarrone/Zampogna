# RC lowpass

Voltage across the capacitor, with inverted polarity. The analog cutoff
spans 0.1–0.4 times the sample rate. `rc_lowpass3` cascades three stages.

```sh
node ../../../src/zampogna-cli.js -t js -i rc_lowpass -c cutoff -V cutoff=0.5 rc_lowpass.crm
```

[wave digital elements](https://www.dsprelated.com/freebooks/pasp/Physical_Derivation_Wave_Digital.html) · [series adaptor](https://www.dsprelated.com/freebooks/pasp/General_Series_Adaptor_Force.html)
