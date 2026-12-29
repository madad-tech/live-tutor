# look.sh video -> 12 frames spread over it
d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 final/bayna-$1.mp4); ffmpeg -v error -y -i final/bayna-$1.mp4 -vf "fps=12/$d,scale=250:-1,tile=12x1" -frames:v 1 lk-$1.jpg; echo "$1 $d s"
