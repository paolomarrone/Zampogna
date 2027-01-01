# Ciaramella and wdf_compiler

Compare the four circuits from [Performance-Oriented Wave Digital Circuit Emulation](https://dafx26.mit.edu/assets/papers/DAFx26_paper_23.pdf)
at 48 kHz. Run from this directory.

```sh
./benchmark.sh
```

The script compiles the C++ checked into [crm/](crm/) and downloads the
[pinned wdf_compiler reference](https://github.com/Chowdhury-DSP/wdf_compiler/tree/b358f22e27902840adc7f04783d3a21e8386ec66)
on first use. Each circuit compares 8,192 samples before timing. The maximum
absolute error must stay within `1e-5`.

The [RC lowpass](crm/rc_lowpass) runs twice. The first version uses a
generic series adaptor. The second combines the source and resistor.
Both use the same reduced `wdf_compiler` reference.

- The default build needs Git, Clang with C++20 and LLD. Run `./prepare.sh` to build only.
- Plots need Python 3 and gnuplot. Set `WDF_BENCH_PLOTS=0` to skip them.
- Use `./benchmark.sh 1000000 3` for three runs of one million samples.
- Set `CXX` to change compilers. For plain `-O3`, run
  `WDF_BENCH_NATIVE=0 WDF_BENCH_LTO=0 ./benchmark.sh`.

## Measurements

Times are in ns/sample. Each time is the median of three executions, each
taking the best of seven runs of 10 million samples. The ratio divides the
Ciaramella median by the reference median. A ratio below 1 favors Ciaramella.

The default build uses `-O3 -march=native -flto=thin -fuse-ld=lld`.

### Intel i9-14900KF

Linux, `taskset -c 8`, Clang 21.1.8.

[Code measured](https://github.com/paolomarrone/Zampogna/tree/eb8763b846e82dffe72729d104d0e4fca85470d7/examples/wdf_comp) · [Raw results](results.csv) · Maximum sample error `6.56e-7`

| Circuit | Build | Ciaramella | wdf_compiler | Ratio |
| --- | --- | ---: | ---: | ---: |
| [RC lowpass](crm/rc_lowpass) | Native + ThinLTO | 2.992 | 0.724 | 4.13 |
| | `-O3` | 3.704 | 1.238 | 2.99 |
| [Pre-amp EQ](crm/preamp_eq) | Native + ThinLTO | 10.484 | 11.306 | 0.93 |
| | `-O3` | 12.727 | 14.225 | 0.89 |
| [Diode clipper](crm/diode_clipper) | Native + ThinLTO | 22.436 | 21.885 | 1.03 |
| | `-O3` | 24.706 | 24.125 | 1.02 |
| [Baxandall EQ](crm/baxandall_eq) | Native + ThinLTO | 10.758 | 11.685 | 0.92 |
| | `-O3` | 11.200 | 12.937 | 0.87 |

### ARM Cortex-A720, 2027-01-01

Android/Termux, `taskset -c 6`, Clang 21.1.8. Both builds used
`CXXFLAGS=-D__ARM_NEON__=1` because this Clang defines `__ARM_NEON`
and the reference library checks `__ARM_NEON__`.

The four C++ processors were regenerated with Zampogna `f6ac0c7` using
the default optimization passes. Ciaramella uses the generic series adaptor
for RC lowpass. The pinned reference (`b358f22`) uses a resistive source.

[Code measured](https://github.com/paolomarrone/Zampogna/tree/9e2b2a6508e61740d0ae113082b495ffd261f857/examples/wdf_comp) · [Raw results](results-2027-01-01-aarch64.csv) · Maximum sample error `4.77e-7`

| Circuit | Build | Ciaramella | wdf_compiler | Ratio |
| --- | --- | ---: | ---: | ---: |
| RC lowpass | Native + ThinLTO | 5.546 | 2.017 | 2.750 |
| | `-O3` | 6.304 | 1.982 | 3.181 |
| Pre-amp EQ | Native + ThinLTO | 19.616 | 21.214 | 0.925 |
| | `-O3` | 18.405 | 24.154 | 0.762 |
| Diode clipper | Native + ThinLTO | 48.925 | 46.458 | 1.053 |
| | `-O3` | 44.413 | 45.829 | 0.969 |
| Baxandall EQ | Native + ThinLTO | 22.146 | 21.571 | 1.027 |
| | `-O3` | 22.143 | 20.926 | 1.058 |

All 24 output checks passed. For the diode clipper, the faster implementation
varied between executions in both builds.

### RC lowpass with a resistive source

We measured both [RC variants](crm/rc_lowpass) again on the same Cortex-A720
with the same compiler, build flags and timing protocol. Each row includes
its own measurement of the reduced reference.

| Ciaramella variant | Build | Ciaramella | wdf_compiler | Ratio |
| --- | --- | ---: | ---: | ---: |
| Generic | Native + ThinLTO | 5.220 | 1.872 | 2.788 |
| Reduced | Native + ThinLTO | 1.868 | 1.869 | 0.999 |
| Generic | `-O3` | 5.952 | 1.867 | 3.188 |
| Reduced | `-O3` | 2.473 | 1.866 | 1.325 |

The reduced variant matched the reference on all 8,192 validation samples
at 48 kHz in both builds. See the [12 measurements](results-2027-01-01-rc-reduced.csv).

## Impulse spectra

Each plot shows the magnitude spectrum of a 16,384-sample impulse response
and the magnitude of the difference between the two spectra. The nonlinear
diode clipper response depends on the impulse amplitude, here 1 V.

| RC lowpass | Pre-amp EQ |
| --- | --- |
| ![RC lowpass](plots/rc_lowpass.png) | ![Pre-amp EQ](plots/preamp_eq.png) |

| Diode clipper | Baxandall EQ |
| --- | --- |
| ![Diode clipper](plots/diode_clipper.png) | ![Baxandall EQ](plots/baxandall_eq.png) |
