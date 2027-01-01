# Tibia

Build the [RC lowpass](../wdf/rc_lowpass.crm), [stereo Regalia](../filters/regalia.crm)
or [three-band EQ](../filters/eq3.crm) as a plugin, app or firmware.

Run `npm ci` at the repository root. Clone [Tibia](https://github.com/paolomarrone/tibia/tree/perone)
(branch `perone`) beside Zampogna or set `TIBIA_DIR` to its checkout.

From this directory, point Tibia at the `dot` module installed by `npm ci`,
generate the Perone projects and build the EQ.

```sh
export NODE_PATH="$PWD/../../node_modules${NODE_PATH:+:$NODE_PATH}"
./gen.sh perone
make -C build/eq3/perone
```

Pass multiple formats with `./gen.sh lv2 vst3`, or run `./gen.sh` for all formats.
Each project lives in `build/<effect>/<format>/`.

## Formats

| Format | Build requirements |
| --- | --- |
| `perone` | Linux and a C compiler. For Wasm use `make -C build/eq3/perone PERONE_PLATFORM=wasm32`. |
| `lv2` | LV2 headers and pkg-config |
| `vst3` | [VST3 C API](https://github.com/steinbergmedia/vst3_c_api) |
| `cmd` | [tinywav](https://github.com/mhroth/tinywav) |
| `web` | OpenSSL. Serve `build/eq3/web/build/web/` on localhost. |
| `android` | [miniaudio](https://github.com/mackron/miniaudio), SDK, NDK and JDK. See [Make settings](https://github.com/paolomarrone/tibia/blob/perone/test/vars-pre.mk). |
| `ios` | miniaudio, XcodeGen and Xcode |
| `daisy-seed` | Arm GNU Toolchain and a built [libDaisy](https://github.com/electro-smith/libDaisy) |

Both Wasm targets use Clang and LLD. The examples use [Brickworks](https://github.com/Orastron/brickworks)
for [math functions](dsp_math.h) on Wasm. Put dependencies beside Zampogna
or override their paths in [vars-pre.mk](vars-pre.mk).

## Using your own block

From the repository root, generate a Tibia wrapper with `-t tibia`.

```sh
node src/zampogna-cli.js -t tibia -i eq3 -c bass,mid,treble,trim examples/filters/eq3.crm
```

`build/tibia/` contains the C processor, `plugin.h` and a starter `product.json`.
Compile the wrapper once. It includes the processor's `.c` file directly.

[gen.sh](gen.sh) loads `<block>.json` last. To customize ranges, labels or
units, include the full `product` object as in [eq3.json](eq3.json).
Keep parameters in block order.
