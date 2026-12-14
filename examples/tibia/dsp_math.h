#ifdef __wasm__
#define BW_NO_DEBUG
#define BW_NO_MATH_H
#define INFINITY __builtin_inff()
#include <bw_math.h>

#define dsp_tan bw_tanf
#define dsp_cos bw_cosf
#define dsp_min bw_minf

// Both EQs use pow only for decibels.
static inline float dsp_pow(float base, float exponent) {
	if (base != 10.f)
		__builtin_trap();
	return bw_pow10f(exponent);
}
#else
#include <math.h>
#define dsp_tan tanf
#define dsp_cos cosf
#define dsp_min fminf
#define dsp_pow powf
#endif
