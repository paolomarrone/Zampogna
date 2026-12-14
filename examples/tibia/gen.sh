#!/bin/sh
set -efu

dir=$(cd "$(dirname "$0")" && pwd)
root="$dir/../.."
tibia=${TIBIA_DIR:-"$root/../tibia"}
targets=${*:-"perone lv2 vst3 cmd web android ios daisy-seed"}

for target in $targets; do
	if [ ! -d "$tibia/templates/$target-make" ]; then
		echo "Missing Tibia template: $tibia/templates/$target-make" >&2
		exit 1
	fi
done

generate() {
	name=$1
	crm="$dir/../$2"
	shift 2
	out="$dir/build/$name"

	node "$root/src/zampogna-cli.js" -t tibia -i "$name" -o "$out" "$@" "$crm"
	cp "$dir/dsp_math.h" "$out/tibia/"
	product="${crm%/*}/product.json"
	[ -f "$product" ] || product="$out/tibia/product.json"
	json="$product,$dir/common.json,$dir/$name.json"
	node "$tibia/tibia" "$json" "$tibia/templates/api" "$out/tibia"

	for target in $targets; do
		project="$out/$target"
		echo "$name/$target"
		for template in "$target" "$target-make"; do
			node "$tibia/tibia" "$json" "$tibia/templates/$template" "$project"
		done
		echo 'include ../../../vars-pre.mk' > "$project/vars-pre.mk"
		case $target in
			web)
				node "$tibia/tibia" "$json" "$tibia/templates/web-demo" "$project"
				mv "$project/vars-extra-web-demo.mk" "$project/vars-extra.mk"
				mv "$project/rules-extra-web-demo.mk" "$project/rules-extra.mk"
				;;
			ios)
				cp "$out/tibia/plugin.h" "$project/src/"
				;;
		esac
	done
}

generate rc_lowpass wdf/rc_lowpass/rc_lowpass.crm -c cutoff -V cutoff=0.5
set -- -B tan=dsp_tan,cos=dsp_cos,min=dsp_min,pow=dsp_pow -H dsp_math.h
generate regalia_stereo filters/regalia/regalia.crm -c low,high,peak -V low=0.5,high=0.5,peak=0.5 "$@"
generate eq3 filters/eq3/eq3.crm -c bass,mid,treble,trim "$@"
