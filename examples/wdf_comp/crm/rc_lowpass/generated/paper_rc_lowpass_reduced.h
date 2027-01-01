#pragma once

class paper_rc_lowpass_reduced
{
public:
	void setSampleRate(float sampleRate);
	void reset();
	void process(float *x, float *y_out_, int nSamples);

private:
	float ce_3 = 0.0f;
	float ca_3 = 0.0f;
	float _delayed_0 = 0.0f;

	float fs = 0.0f;
	char firstRun = 1;
};
