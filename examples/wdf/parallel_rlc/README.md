# Parallel RLC resonator

The parallel load gives a bandpass response. The voltage across the source
resistor gives the complementary notch.

```sh
node ../../../src/zampogna-cli.js -t C -i parallel_rlc -c frequency,q \
    -V frequency=0.35,q=0.5 parallel_rlc.crm
```

[parallel adaptor](https://www.dsprelated.com/freebooks/pasp/General_Parallel_Adaptor_Force.html) · [wave digital elements](https://www.dsprelated.com/freebooks/pasp/Physical_Derivation_Wave_Digital.html)
