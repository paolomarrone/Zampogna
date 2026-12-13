# Guitar pickup

A pickup coil drives a 570 pF cable and a 333 kΩ load. The tone control
varies the resistance in series with a 22 nF capacitor from 1 to 250 kΩ.

```sh
node ../../../src/zampogna-cli.js -t C -i guitar_pickup -c tone -V tone=0.5 guitar_pickup.crm
```

[Acoustics and Modeling of Pickups](https://www.researchgate.net/publication/234034228_Acoustics_and_Modeling_of_Pickups) · [guitar pickup equivalent circuits](https://macalisterelectronics.com/guitar-pickup-equivalent-circuits.html)
