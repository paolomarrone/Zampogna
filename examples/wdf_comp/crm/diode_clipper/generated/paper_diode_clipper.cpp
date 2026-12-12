#include "paper_diode_clipper.h"

static const float paper_diode_clipper_extra_0 = (1.0f / 1000.0f);
static const float paper_diode_clipper_extra_3 = (2.0f * 0.02585f);
static const float reciprocal_5 = (1.0f / 0.02585f);

void paper_diode_clipper::reset()
{
	firstRun = 1;
}

void paper_diode_clipper::setSampleRate(float sampleRate)
{
	fs = sampleRate;
	const float R0_2 = (0.5f / (0.000001f * fs));
	const float R0_4 = (1.0f / ((1.0f / R0_2) + paper_diode_clipper_extra_0));
	paper_diode_clipper_extra_1 = (R0_4 / R0_2);
	paper_diode_clipper_extra_2 = (R0_4 / 1000.0f);
	logR_5 = wdf_log(((R0_4 * 1e-9f) * reciprocal_5));
}

void paper_diode_clipper::process(float *x, float *y_out_, int nSamples)
{
	if (firstRun) {
		_delayed_4 = 0.0f;
	}
	for (int i = 0; i < nSamples; i++) {
		const float b_2 = _delayed_4;
		const float bu_4 = ((paper_diode_clipper_extra_1 * b_2) + (paper_diode_clipper_extra_2 * x[i]));
		const float lambda_5 = wdf_sign(bu_4);
		const float scaled_5 = ((lambda_5 * bu_4) * reciprocal_5);
		const float bl_4 = (((bu_4 - ((paper_diode_clipper_extra_3 * lambda_5) * (wdf_omega4((logR_5 + scaled_5)) - wdf_omega4((logR_5 - scaled_5))))) + bu_4) - b_2);
		const float y = (0.5f * (bl_4 + b_2));

		_delayed_4 = bl_4;
		y_out_[i] = y;
	}
	firstRun = 0;
}
