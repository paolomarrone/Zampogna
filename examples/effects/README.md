# Effects

[Phaser](fx_phaser.crm) mixes the dry signal with four swept allpasses.
`rate` and `center` are in Hz, `amount` in octaves.

[Compressor](fx_comp.crm) reduces gain above `threshold` (dBFS).
[Noise gate](fx_noise_gate.crm) expands below it. A gate ratio of 4 adds
3 dB of attenuation per dB below threshold. Both use 10–90% attack and
release times in ms.

Use `fx_comp_sc` or `fx_noise_gate_sc` for a separate detector input.
The [sidechain patch](../patches/sidechain.crm) uses a silent pulse as the key.

[Orastron Brickworks examples](https://github.com/Orastron/brickworks/tree/f412e503a08c3ee2656561890eef64365b5a76b7/examples)
