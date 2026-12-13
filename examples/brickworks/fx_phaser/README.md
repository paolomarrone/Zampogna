# Phaser

A sine LFO sweeps four first-order allpasses. The dry signal and the last
stage are summed at unity gain. `rate` and `center` are in Hz, `amount` in octaves.

```sh
node ../../../src/zampogna-cli.js -t C -i fx_phaser -c rate,amount,center \
    -V rate=1,amount=2,center=1000 fx_phaser.crm
```

[Orastron Brickworks · fx_phaser](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples/fx_phaser)
