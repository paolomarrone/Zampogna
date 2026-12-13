# First-order allpass

Capacitor reflectance in direct form. Cutoff changes the phase at unity magnitude.

```sh
node ../../../src/zampogna-cli.js -t C -i allpass -c cutoff -V cutoff=0.5 allpass.crm
```

[element reflectances](https://www.dsprelated.com/freebooks/pasp/Physical_Derivation_Wave_Digital.html) · [PyWDF passive all-pass example](https://www.dafx.de/paper-archive/2023/DAFx23_paper_23.pdf)
