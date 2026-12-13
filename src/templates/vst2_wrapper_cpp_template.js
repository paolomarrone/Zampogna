module.exports = `#include "{{=it.class_name}}_vst2_wrapper.h"

AudioEffect *createEffectInstance(audioMasterCallback audioMaster) { return new Effect(audioMaster); }

Effect::Effect(audioMasterCallback audioMaster) : AudioEffectX(audioMaster, 1, {{=it.control_inputs.length}}) {
	setNumInputs({{=it.audio_inputs.length}});
	setNumOutputs({{=it.outputs.length}});
	setUniqueID('fxfx');
	DECLARE_VST_DEPRECATED(canMono) ();
	canProcessReplacing();
	vst_strncpy(programName, "Effect", kVstMaxProgNameLen);
}

Effect::~Effect() {}

bool Effect::getProductString(char* text) { vst_strncpy(text, "Effect", kVstMaxProductStrLen); return true; }
bool Effect::getVendorString(char* text) { vst_strncpy(text, "Ciaramella", kVstMaxVendorStrLen); return true; }
bool Effect::getEffectName(char* name) { vst_strncpy(name, "Effect", kVstMaxEffectNameLen); return true; }

void Effect::setProgramName(char *name) { vst_strncpy(programName, name, kVstMaxProgNameLen); }
void Effect::getProgramName(char *name) { vst_strncpy(name, programName, kVstMaxProgNameLen); }

bool Effect::getProgramNameIndexed(VstInt32 category, VstInt32 index, char* name) {
	if (index == 0) {
		getProgramName(name);
		return true;
	}
	return false;
}

void Effect::setParameter(VstInt32 index, float value) {
	switch (index) {
	{{~it.control_inputs:c}}
	case {{=it.control_inputs.indexOf(c)}}:
		instance.set{{=c}}(value);
		break;{{~}}
	}
}

float Effect::getParameter(VstInt32 index) {
	float v = 0.f;
	switch (index) {
	{{~it.control_inputs:c}}
	case {{=it.control_inputs.indexOf(c)}}:
		v = instance.get{{=c}}();
		break;{{~}}
	}
	return v;
}

void Effect::getParameterName(VstInt32 index, char *text) {
	{{?it.control_inputs.length}}static const char *names[] = { {{=it.control_inputs.map(c => '"' + c + '"').join(', ')}} };
	vst_strncpy(text, index >= 0 && index < {{=it.control_inputs.length}} ? names[index] : "", kVstMaxParamStrLen);{{??}}text[0] = '\\0';{{?}}
}

void Effect::getParameterDisplay(VstInt32 index, char *text) {
	text[0] = '\\0';
}

void Effect::getParameterLabel(VstInt32 index, char *text)  {
	text[0] = '\\0';
}

void Effect::setSampleRate(float sampleRate) {
	instance.setSampleRate(sampleRate);
	instance.reset();
}

void Effect::process(float **inputs, float **outputs, VstInt32 sampleFrames) {
	instance.process({{~it.audio_inputs:a:i}}inputs[{{=i}}], {{~}}{{~it.outputs:o:i}}outputs[{{=i}}], {{~}}sampleFrames);
}

void Effect::processReplacing(float **inputs, float **outputs, VstInt32 sampleFrames) {
	process(inputs, outputs, sampleFrames);
}
`
