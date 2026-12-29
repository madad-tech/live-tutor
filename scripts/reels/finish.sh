# bash finish.sh <name> <take> : a chosen take -> final/bayna-<name>.mp4 (voice, picture, music, checks, strip of 12 pictures). Needs the app on port 3200. About 4 minutes.
cd "$(dirname "$0")"; n=$1; t=$1-$2; mkdir -p out final
NODE_USE_ENV_PROXY=1 node voice.mjs $t && node play.cjs $t > out/$t.txt 2>&1 || { echo "$t FAILED"; tail -3 out/$t.txt; exit 1; }
end=$(grep -oP '(?<=ends )[0-9.]+' out/$t.txt); track=$(node -p 'JSON.parse(fs.readFileSync("videos.json"))[process.argv[1]].music' $n)
python3 music.py out/$n.mp4 final/bayna-$n.mp4 $track $end && python3 check.py $n $t && bash look.sh $n
