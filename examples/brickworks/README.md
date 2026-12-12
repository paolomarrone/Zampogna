# Brickworks effects

Independent Ciaramella reimplementations of five effects from
[Orastron's Brickworks](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples).

[Phaser](fx_phaser) · [Cabinet](fx_cab) · [Three-band EQ](fx_eq_3band) · [Compressor](fx_comp) · [Noise gate](fx_noise_gate)

Use `-V` to initialize the smoothed controls at their starting values.

```sh
node ../../src/zampogna-cli.js -t C -i fx_phaser -c rate,amount,center \
    -V rate=1,amount=2,center=1000 fx_phaser/fx_phaser.crm
```
