#include "paper_rc_lowpass_reduced.h"

void paper_rc_lowpass_reduced::reset()
{
	firstRun = 1;
}

void paper_rc_lowpass_reduced::setSampleRate(float sampleRate)
{
	fs = sampleRate;
	const float R0_2 = (0.5f / (0.000001f * fs));
	ce_3 = ((2.0f * R0_2) / (1000.0f + R0_2));
	ca_3 = (1.0f - ce_3);
}

void paper_rc_lowpass_reduced::process(float *x, float *y_out_, int nSamples)
{
	if (firstRun) {
		_delayed_0 = 0.0f;
	}
	float _delayed_0_local = _delayed_0;
	for (int i = 0; i < nSamples; i++) {
		const float b_2 = _delayed_0_local;
		const float b_3 = ((ca_3 * b_2) - (ce_3 * x[i]));
		const float y = (0.5f * (b_3 + b_2));

		_delayed_0_local = b_3;
		y_out_[i] = y;
	}
	_delayed_0 = _delayed_0_local;
	firstRun = 0;
}
