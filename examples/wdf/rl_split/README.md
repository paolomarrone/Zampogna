# RL lowpass and highpass

The voltages across R and L give complementary outputs. Their sum recovers the input.

```sh
node ../../../src/zampogna-cli.js -t C -i rl_split -c cutoff -V cutoff=0.5 rl_split.crm
```

[inductor reflectance](https://www.dsprelated.com/freebooks/pasp/Physical_Derivation_Wave_Digital.html) · [series adaptor](https://www.dsprelated.com/freebooks/pasp/General_Series_Adaptor_Force.html)
