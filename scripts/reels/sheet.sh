for n in "$@"; do rm -f takes/$n.jpg; ffmpeg -v error -y -pattern_type glob -i "takes/$n/*.png" -vf "scale=280:-1,tile=7x1" -frames:v 1 takes/$n.jpg; done
