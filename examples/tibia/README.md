# Tibia

Build [RC lowpass](../wdf/rc_lowpass), [stereo Regalia](../filters/regalia)
and [three-band EQ](../filters/eq3) as plugins, apps or firmware.

Run `npm ci` at the repository root. Clone [Tibia](https://github.com/paolomarrone/tibia/tree/perone)
(branch `perone`) beside Zampogna or set `TIBIA_DIR` to its checkout.

From this directory, generate all projects and build one with Make.

```sh
./gen.sh
make -C build/eq3/perone
```

`./gen.sh lv2 vst3` generates just the LV2 and VST3 projects.
Each project lives in `build/<effect>/<format>/` and writes its output to
its own `build/` directory.

| Format | Build requirements |
| --- | --- |
| `perone` | Linux and a C compiler. For Wasm use `make -C build/eq3/perone PERONE_PLATFORM=wasm32`. |
| `lv2` | LV2 headers and pkg-config |
| `vst3` | [VST3 C API](https://github.com/steinbergmedia/vst3_c_api) |
| `cmd` | [tinywav](https://github.com/mhroth/tinywav) |
| `web` | OpenSSL. Serve `build/eq3/web/build/web/` on localhost. |
| `android` | [miniaudio](https://github.com/mackron/miniaudio), SDK, NDK and JDK. Pass [Android SDK, JAR and signing settings](https://github.com/paolomarrone/tibia/blob/perone/test/vars-pre.mk) to Make. |
| `ios` | miniaudio, XcodeGen and Xcode |
| `daisy-seed` | Arm GNU Toolchain and a built [libDaisy](https://github.com/electro-smith/libDaisy) |

Both Wasm targets use Clang and LLD. The EQs use [Brickworks](https://github.com/Orastron/brickworks)
for [math functions](dsp_math.h) on Wasm. Put dependencies beside Zampogna
or override their paths in [vars-pre.mk](vars-pre.mk).

`gen.sh` uses Zampogna's generated metadata unless a `product.json` sits next
to the source, as in [EQ3](../filters/eq3/product.json). Each effect has a
separate file for IDs and pin assignments, e.g. [eq3.json](eq3.json).
