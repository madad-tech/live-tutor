V=${1:-final-voice-only}; O=${2:-final-music}
while read f t e; do python3 music.py $V/bayna-$f.mp4 $O/bayna-$f.mp4 $t $e & done <<X
every-year-feels-faster 3-cinematic 30.25
red-or-blue-button 2-modern 40.32
how-many-dates 1-acoustic 40.22
billionaire 2-modern 30.9
mirror-or-photo 1-acoustic 31.15
cuba 4-sober 38.3
X
wait
