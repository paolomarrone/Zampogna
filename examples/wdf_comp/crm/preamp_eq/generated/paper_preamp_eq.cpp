#include "paper_preamp_eq.h"

void paper_preamp_eq::reset()
{
	firstRun = 1;
}

void paper_preamp_eq::setSampleRate(float sampleRate)
{
	fs = sampleRate;
	const float R0_3 = (0.5f / (1.5e-7f * fs));
	const float R0_7 = (0.5f / (0.0000033f * fs));
	const float R0_10 = (0.5f / (2.7e-9f * fs));
	const float R0_15 = (0.5f / (4.7e-9f * fs));
	const float R0_11 = (80000.0f + R0_10);
	paper_preamp_eq_extra_0 = (R0_10 / R0_11);
	const float R0_4 = (1.0f / (0.00006666667f + (1.0f / R0_3)));
	paper_preamp_eq_extra_1 = (R0_4 / R0_3);
	paper_preamp_eq_extra_2 = ((R0_4 / 15000.0f) * 0.0f);
	const float R0_6 = (4674.0f + R0_4);
	const float R0_13 = (1.0f / (0.0001f + (1.0f / R0_11)));
	paper_preamp_eq_extra_3 = (R0_4 / R0_6);
	paper_preamp_eq_extra_4 = (R0_13 / R0_11);
	paper_preamp_eq_extra_5 = ((R0_13 / 10000.0f) * 0.0f);
	const float R0_8 = (1.0f / ((1.0f / R0_6) + (1.0f / R0_7)));
	paper_preamp_eq_extra_6 = (R0_8 / R0_6);
	paper_preamp_eq_extra_7 = (R0_8 / R0_7);
	const float R0_14 = (R0_13 + R0_8);
	paper_preamp_eq_extra_8 = (R0_13 / R0_14);
	paper_preamp_eq_extra_9 = (R0_8 / R0_14);
	const float R0_17 = (R0_15 + R0_14);
	paper_preamp_eq_extra_10 = (R0_15 / R0_17);
	paper_preamp_eq_extra_11 = (R0_14 / R0_17);
}

void paper_preamp_eq::process(float *x, float *y_out_, int nSamples)
{
	if (firstRun) {
		_delayed_15 = 0.0f;
		_delayed_13 = 0.0f;
		_delayed_14 = 0.0f;
		_delayed_12 = 0.0f;
	}
	float _delayed_12_local = _delayed_12;
	float _delayed_13_local = _delayed_13;
	float _delayed_14_local = _delayed_14;
	float _delayed_15_local = _delayed_15;
	for (int i = 0; i < nSamples; i++) {
		const float b_3 = _delayed_15_local;
		const float b_7 = _delayed_13_local;
		const float b_10 = _delayed_14_local;
		const float b_15 = _delayed_12_local;
		const float bu_11 = -((0.0f + b_10));
		const float bu_4 = (paper_preamp_eq_extra_2 + (paper_preamp_eq_extra_1 * b_3));
		const float bu_13 = (paper_preamp_eq_extra_5 + (paper_preamp_eq_extra_4 * bu_11));
		const float bu_6 = -((0.0f + bu_4));
		const float bu_8 = ((paper_preamp_eq_extra_6 * bu_6) + (paper_preamp_eq_extra_7 * b_7));
		const float bu_14 = -((bu_13 + bu_8));
		const float sum_17 = ((((2.0f * x[i]) - -((b_15 + bu_14))) + b_15) + bu_14);
		const float sum_14 = (((bu_14 - (paper_preamp_eq_extra_11 * sum_17)) + bu_13) + bu_8);
		const float junction_8 = ((bu_8 - (paper_preamp_eq_extra_9 * sum_14)) + bu_8);
		const float br_8 = (junction_8 - b_7);
		const float y = (0.5f * (br_8 + b_7));

		_delayed_12_local = (b_15 - (paper_preamp_eq_extra_10 * sum_17));
		_delayed_13_local = br_8;
		_delayed_14_local = (b_10 - (paper_preamp_eq_extra_0 * (((((bu_13 - (paper_preamp_eq_extra_8 * sum_14)) + bu_13) - bu_11) + 0.0f) + b_10)));
		_delayed_15_local = (((bu_4 - (paper_preamp_eq_extra_3 * (((junction_8 - bu_6) + 0.0f) + bu_4))) + bu_4) - b_3);
		y_out_[i] = y;
	}
	_delayed_12 = _delayed_12_local;
	_delayed_13 = _delayed_13_local;
	_delayed_14 = _delayed_14_local;
	_delayed_15 = _delayed_15_local;
	firstRun = 0;
}
