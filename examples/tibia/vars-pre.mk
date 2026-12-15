DEPS_DIR := $(abspath ../../../../../..)
BRICKWORKS_DIR ?= $(DEPS_DIR)/brickworks
VST3_C_API_DIR ?= $(DEPS_DIR)/vst3_c_api
TINYWAV_DIR ?= $(DEPS_DIR)/tinywav
LIBDAISY_DIR ?= $(DEPS_DIR)/libDaisy
MINIAUDIO_DIR ?= $(DEPS_DIR)/miniaudio

PLUGIN_DIR := ../tibia
API_DIR := ../tibia

ifneq ($(filter web perone,$(TEMPLATE)),)
CFLAGS_EXTRA += -I"$(BRICKWORKS_DIR)/include"
endif
ifneq ($(filter web wasm32,$(TEMPLATE) $(PERONE_PLATFORM)),)
# Tibia's Wasm string.h only provides memcpy and memset.
CFLAGS_EXTRA += -Dmemcmp=__builtin_memcmp
endif
ifeq ($(TEMPLATE),vst3)
CFLAGS_EXTRA += -I"$(VST3_C_API_DIR)"
endif
ifneq ($(filter cmd lv2 vst3,$(TEMPLATE)),)
LDLIBS_EXTRA += -lm
endif
ifneq ($(filter android ios,$(TEMPLATE)),)
# Tibia generates several files in one step on mobile.
.NOTPARALLEL:
CXXFLAGS_EXTRA += -I$(MINIAUDIO_DIR)
endif
ifeq ($(TEMPLATE),ios)
PLUGIN_DIR := src
CXXFLAGS_EXTRA += -I$(abspath ../tibia)
endif
