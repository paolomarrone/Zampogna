#include "paper_baxandall_eq.h"
#include <cstring>

void paper_baxandall_eq::reset()
{
	firstRun = 1;
}

void paper_baxandall_eq::setSampleRate(float sampleRate)
{
	if (fs != sampleRate) {
		treble_CHANGED = 1;
		bass_CHANGED = 1;
	}
	fs = sampleRate;
	paper_baxandall_eq_extra_0 = (1.0f / fs);
	paper_baxandall_eq_extra_1 = (0.5f / (6.4e-9f * fs));
	paper_baxandall_eq_extra_2 = (0.5f / (6.4e-8f * fs));
	R0_14 = (0.5f / (0.000001f * fs));
}

void paper_baxandall_eq::process(float *x, float *y_out_, int nSamples)
{
	if (firstRun || std::memcmp(&treble, &treble_z1, sizeof(float)))
		treble_CHANGED = 1;
	if (firstRun || std::memcmp(&bass, &bass_z1, sizeof(float)))
		bass_CHANGED = 1;
	if (treble_CHANGED) {
		const float trebleA = (100000.0f * treble);
		const float trebleB = (100000.0f * (1.0f - treble));
		const float resA = ((trebleA * 10000.0f) / (trebleA + 10000.0f));
		const float resB = ((trebleB * 1000.0f) / (trebleB + 1000.0f));
		const float paper_baxandall_eq_extra_5 = (1.28e-8f * resA);
		const float paper_baxandall_eq_extra_6 = (1.28e-7f * resB);
		R0_2 = (resA + paper_baxandall_eq_extra_1);
		const float R0_3 = (resB + paper_baxandall_eq_extra_2);
		k_2 = (paper_baxandall_eq_extra_5 / (paper_baxandall_eq_extra_5 + paper_baxandall_eq_extra_0));
		k_3 = (paper_baxandall_eq_extra_6 / (paper_baxandall_eq_extra_6 + paper_baxandall_eq_extra_0));
		paper_baxandall_eq_extra_7 = (R0_2 + 10000.0f);
		R0_5 = (1.0f / (0.000001f + (1.0f / R0_3)));
		paper_baxandall_eq_extra_10 = (R0_5 / R0_3);
		paper_baxandall_eq_extra_11 = ((R0_5 / 1000000.0f) * 0.0f);
		paper_baxandall_eq_extra_12 = (R0_2 + R0_5);
		paper_baxandall_eq_extra_13 = (R0_5 + 10000.0f);
		paper_baxandall_eq_extra_19 = ((R0_2 * R0_5) + (paper_baxandall_eq_extra_12 * 10000.0f));
	}
	if (bass_CHANGED) {
		const float R_10 = (100000.0f * bass);
		const float R_7 = (100000.0f * (1.0f - bass));
		const float paper_baxandall_eq_extra_3 = (4.4e-8f * R_10);
		const float paper_baxandall_eq_extra_4 = (4.4e-7f * R_7);
		const float twoRC_10 = paper_baxandall_eq_extra_3;
		const float twoRC_7 = paper_baxandall_eq_extra_4;
		k_10 = (twoRC_10 / (twoRC_10 + paper_baxandall_eq_extra_0));
		const float R0_10 = (R_10 / (1.0f + (paper_baxandall_eq_extra_3 * fs)));
		k_7 = (twoRC_7 / (twoRC_7 + paper_baxandall_eq_extra_0));
		const float R0_7 = (R_7 / (1.0f + (paper_baxandall_eq_extra_4 * fs)));
		R0_12 = (10000.0f + R0_10);
		R0_9 = (1000.0f + R0_7);
		paper_baxandall_eq_extra_8 = (R0_10 / R0_12);
		paper_baxandall_eq_extra_9 = (R0_7 / R0_9);
	}
	if (bass_CHANGED || treble_CHANGED) {
		s00_13 = baxandall_scattering(0.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s01_13 = baxandall_scattering(1.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s03_13 = baxandall_scattering(3.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s04_13 = baxandall_scattering(4.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s05_13 = baxandall_scattering(5.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s10_13 = baxandall_scattering(6.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s11_13 = baxandall_scattering(7.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s13_13 = baxandall_scattering(9.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s14_13 = baxandall_scattering(10.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s15_13 = baxandall_scattering(11.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s30_13 = baxandall_scattering(18.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s31_13 = baxandall_scattering(19.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s33_13 = baxandall_scattering(21.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s34_13 = baxandall_scattering(22.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s35_13 = baxandall_scattering(23.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s40_13 = baxandall_scattering(24.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s41_13 = baxandall_scattering(25.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s43_13 = baxandall_scattering(27.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s44_13 = baxandall_scattering(28.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s45_13 = baxandall_scattering(29.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s50_13 = baxandall_scattering(30.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s51_13 = baxandall_scattering(31.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s53_13 = baxandall_scattering(33.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		s54_13 = baxandall_scattering(34.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12);
		paper_baxandall_eq_extra_14 = (baxandall_scattering(12.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12) * 0.0f);
		paper_baxandall_eq_extra_15 = (baxandall_scattering(13.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12) * 0.0f);
		paper_baxandall_eq_extra_16 = (baxandall_scattering(15.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12) * 0.0f);
		paper_baxandall_eq_extra_17 = (baxandall_scattering(16.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12) * 0.0f);
		paper_baxandall_eq_extra_18 = (baxandall_scattering(17.0f, R0_2, R0_5, 10000.0f, R0_9, R0_12) * 0.0f);
		const float R0_13 = (((paper_baxandall_eq_extra_19 * R0_9) + ((paper_baxandall_eq_extra_19 + (paper_baxandall_eq_extra_12 * R0_9)) * R0_12)) / ((paper_baxandall_eq_extra_19 + (paper_baxandall_eq_extra_7 * R0_9)) + ((paper_baxandall_eq_extra_13 + R0_9) * R0_12)));
		const float R0_16 = (R0_14 + R0_13);
		paper_baxandall_eq_extra_20 = (R0_14 / R0_16);
		paper_baxandall_eq_extra_21 = (R0_13 / R0_16);
	}
	treble_CHANGED = 0;
	bass_CHANGED = 0;
	if (firstRun) {
		_delayed_23 = 0.0f;
		_delayed_24 = 0.0f;
		_delayed_25 = 0.0f;
		_delayed_26 = 0.0f;
		_delayed_22 = 0.0f;
	}
	float _delayed_22_local = _delayed_22;
	float _delayed_23_local = _delayed_23;
	float _delayed_24_local = _delayed_24;
	float _delayed_25_local = _delayed_25;
	float _delayed_26_local = _delayed_26;
	for (int i = 0; i < nSamples; i++) {
		const float old_2 = _delayed_23_local;
		const float old_3 = _delayed_24_local;
		const float old_7 = _delayed_25_local;
		const float old_10 = _delayed_26_local;
		const float b_14 = _delayed_22_local;
		const float b_2 = -(old_2);
		const float b_3 = -(old_3);
		const float b_10 = (k_10 * old_10);
		const float b_7 = (k_7 * old_7);
		const float bu_12 = -((0.0f + b_10));
		const float bu_9 = -((0.0f + b_7));
		const float bu_5 = (paper_baxandall_eq_extra_11 + (paper_baxandall_eq_extra_10 * b_3));
		const float bu_13 = (((((s05_13 * b_2) + (s15_13 * bu_5)) + paper_baxandall_eq_extra_18) + (s35_13 * bu_9)) + (s45_13 * bu_12));
		const float sum_16 = ((((2.0f * x[i]) - -((b_14 + bu_13))) + b_14) + bu_13);
		const float br_16 = (bu_13 - (paper_baxandall_eq_extra_21 * sum_16));
		const float b0_13 = ((((((s00_13 * b_2) + (s10_13 * bu_5)) + paper_baxandall_eq_extra_14) + (s30_13 * bu_9)) + (s40_13 * bu_12)) + (s50_13 * br_16));
		const float junction_5 = (((((((s01_13 * b_2) + (s11_13 * bu_5)) + paper_baxandall_eq_extra_15) + (s31_13 * bu_9)) + (s41_13 * bu_12)) + (s51_13 * br_16)) + bu_5);
		const float br_5 = (junction_5 - b_3);
		const float y = (0.5f * (junction_5 + 0.0f));

		_delayed_22_local = (b_14 - (paper_baxandall_eq_extra_20 * sum_16));
		_delayed_23_local = (-(b0_13) + (k_2 * (b0_13 + old_2)));
		_delayed_24_local = (-(br_5) + (k_3 * (br_5 + old_3)));
		_delayed_25_local = ((b_7 + (b_7 - (paper_baxandall_eq_extra_9 * ((((((((s03_13 * b_2) + (s13_13 * bu_5)) + paper_baxandall_eq_extra_16) + (s33_13 * bu_9)) + (s43_13 * bu_12)) + (s53_13 * br_16)) + 0.0f) + b_7)))) - old_7);
		_delayed_26_local = ((b_10 + (b_10 - (paper_baxandall_eq_extra_8 * ((((((((s04_13 * b_2) + (s14_13 * bu_5)) + paper_baxandall_eq_extra_17) + (s34_13 * bu_9)) + (s44_13 * bu_12)) + (s54_13 * br_16)) + 0.0f) + b_10)))) - old_10);
		y_out_[i] = y;
	}
	_delayed_22 = _delayed_22_local;
	_delayed_23 = _delayed_23_local;
	_delayed_24 = _delayed_24_local;
	_delayed_25 = _delayed_25_local;
	_delayed_26 = _delayed_26_local;
	treble_z1 = treble;
	bass_z1 = bass;
	firstRun = 0;
}

float paper_baxandall_eq::getbass() {
	return bass;
}
void paper_baxandall_eq::setbass(float value) {
	bass = value;
}

float paper_baxandall_eq::gettreble() {
	return treble;
}
void paper_baxandall_eq::settreble(float value) {
	treble = value;
}
