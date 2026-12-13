# Mass–spring–damper

A force drives a 10 g mass. The output is displacement in metres.
The damping ratio ranges from 0.01 to 1.

```sh
node ../../../src/zampogna-cli.js -t C -i mass_spring_damper -c frequency,damping \
    -V frequency=0.2,damping=0.3 mass_spring_damper.crm
```

[wave digital mass–spring oscillator](https://www.dsprelated.com/freebooks/pasp/Wave_Digital_Mass_Spring_Oscillator.html) · [mass and dashpot in series](https://www.dsprelated.com/freebooks/pasp/Mass_Dashpot_Series.html)
