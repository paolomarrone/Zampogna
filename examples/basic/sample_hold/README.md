# Sample and hold

`[1, 2, 3, 4]` becomes `[1, 1, 3, 3]`. Bypass freezes the sampling phase
and the held value.

```sh
node ../../../src/zampogna-cli.js -t C -i sample_hold -c bypass sample_hold.crm
```
