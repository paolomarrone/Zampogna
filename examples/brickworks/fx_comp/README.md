# Compressor

Feedforward compression above `threshold` (dBFS), with `ratio` from 1 to 20
and makeup `gain` in dB. Attack and release are 10–90% times in ms.
Use `fx_comp_sc` for an independent detector input.

```sh
node ../../../src/zampogna-cli.js -t C -i fx_comp -c threshold,ratio,attack,release,gain \
    -V threshold=-26,ratio=4,attack=4,release=120,gain=3 fx_comp.crm
```

[Orastron Brickworks · fx_comp](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples/fx_comp)
