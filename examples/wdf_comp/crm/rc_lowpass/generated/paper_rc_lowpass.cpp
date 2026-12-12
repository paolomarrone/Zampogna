#include "paper_rc_lowpass.h"

void paper_rc_lowpass::reset()
{
	firstRun = 1;
}

void paper_rc_lowpass::setSampleRate(float sampleRate)
{
	fs = sampleRate;
	const float R0_3 = (0.5f / (0.000001f * fs));
	paper_rc_lowpass_extra_0 = (R0_3 / (1000.0f + R0_3));
}

void paper_rc_lowpass::process(float *x, float *y_out_, int nSamples)
{
	if (firstRun) {
		_delayed_1 = 0.0f;
	}
	for (int i = 0; i < nSamples; i++) {
		const float b_3 = _delayed_1;
		const float br_5 = (b_3 - (paper_rc_lowpass_extra_0 * ((((2.0f * x[i]) - -((0.0f + b_3))) + 0.0f) + b_3)));
		const float y = (0.5f * (br_5 + b_3));

		_delayed_1 = br_5;
		y_out_[i] = y;
	}
	firstRun = 0;
}
