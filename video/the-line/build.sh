#!/bin/bash
# Joins the scenes and the sound into out/the-line.mp4.
# A scene made by a video model replaces ours: put it at ai/<scene>.mp4 (e.g. ai/05-understood.mp4). It is cropped to 16:9 and cut to the scene's length.
# A recorded voice goes in voices/1.wav, 2.wav, 3.wav.
set -e; cd "$(dirname "$0")"; mkdir -p out/use; : > out/list.txt
while read -r id len; do
  src=out/clips/$id.mp4
  if [ -f "ai/$id.mp4" ]; then
    src=out/use/$id.mp4
    ffmpeg -nostdin -y -loglevel error -i "ai/$id.mp4" -an -vf "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,setsar=1,tpad=stop_mode=clone:stop_duration=$len" -t "$len" -c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 "$src"
  fi
  echo "file '$PWD/$src'" >> out/list.txt
done < <(node -e 'for (const s of require("./scenes.json").scenes) console.log(s.id, s.to - s.from)')
in=(-i out/sound.wav); f="[1:a]anull[s0]"; mix="[s0]"; i=2; at=(4300 22000 46600)
for v in 1 2 3; do if [ -f "voices/$v.wav" ]; then in+=(-i "voices/$v.wav"); f+=";[$i:a]aformat=channel_layouts=stereo,adelay=${at[$((v-1))]}:all=1[s$v]"; mix+="[s$v]"; i=$((i+1)); fi; done
f+=";${mix}amix=inputs=$((i-1)):normalize=0:duration=first,alimiter=limit=0.89[a]"
ffmpeg -y -loglevel error -f concat -safe 0 -i out/list.txt "${in[@]}" -filter_complex "$f" -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 256k -movflags +faststart out/the-line.mp4
ffprobe -v error -show_entries stream=codec_type,duration,width,height -of compact out/the-line.mp4
