# Cabinet

Four state-variable filters shape the low and high resonances. The cutoff
controls cover 50–200 Hz and 2–8 kHz. All three controls take percentages.

```sh
node ../../../src/zampogna-cli.js -t C -i fx_cab -c cutoff_low,cutoff_high,tone \
    -V cutoff_low=50,cutoff_high=50,tone=50 fx_cab.crm
```

[Orastron Brickworks · fx_cab](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples/fx_cab)
