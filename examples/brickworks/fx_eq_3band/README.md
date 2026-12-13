# Three-band EQ

Two second-order shelves surround a peaking filter. Each band has a cutoff
in Hz and gain in dB. The shelves take Q and the peak takes bandwidth in octaves.
Controls use 5 ms smoothing.

```sh
node ../../../src/zampogna-cli.js -t C -i fx_eq_3band \
    -c ls_cutoff,ls_gain,ls_q,peak_cutoff,peak_gain,peak_bw,hs_cutoff,hs_gain,hs_q \
    -V ls_cutoff=120,ls_gain=6,ls_q=0.7,peak_cutoff=1000,peak_gain=-6,peak_bw=1,hs_cutoff=8000,hs_gain=3,hs_q=0.7 \
    fx_eq_3band.crm
```

[Orastron Brickworks · fx_eq_3band](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples/fx_eq_3band)
