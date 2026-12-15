# Amplifier

`level` runs from silence to twice the input amplitude. Unity gain at 0.5.

```sh
node ../../../src/zampogna-cli.js -t js -i amp -c level -V level=0.5 amp.crm
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/js
```

Open [main.html](http://127.0.0.1:8000/main.html), click **Start** and allow microphone access.
