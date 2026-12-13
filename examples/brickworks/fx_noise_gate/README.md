# Noise gate

Downward expansion below `threshold` (dBFS). A ratio of 4 adds 3 dB of
attenuation per dB below threshold. Attack and release are 10–90% times in ms.
Use `fx_noise_gate_sc` for an independent detector input.

```sh
node ../../../src/zampogna-cli.js -t C -i fx_noise_gate -c threshold,ratio,attack,release \
    -V threshold=-28,ratio=4,attack=2,release=90 fx_noise_gate.crm
```

[Orastron Brickworks · fx_noise_gate](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples/fx_noise_gate)
