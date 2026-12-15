# Series RLC

The voltages across C, R and L give lowpass, bandpass and highpass outputs.
The `q` control maps 0–1 to a quality factor of 0.5–10.

```sh
node ../../../src/zampogna-cli.js -t C -i series_rlc -c frequency,q \
    -V frequency=0.35,q=0.5 series_rlc.crm
```

[wave digital elements](https://www.dsprelated.com/freebooks/pasp/Physical_Derivation_Wave_Digital.html) · [general series adaptor](https://www.dsprelated.com/freebooks/pasp/General_Series_Adaptor_Force.html)
