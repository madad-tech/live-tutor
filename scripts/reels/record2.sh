# bash record2.sh "ex2 a" "dog2 a" ... : like q.sh, with the guide character of the old video (cast/, written by openings.py)
cd "$(dirname "$0")"; mkdir -p log; printf '%s\n' "$@" | xargs -P 4 -L 1 sh -c 'n=${0%2}; CAST=cast/$n.json timeout 300 node rec.cjs $0 $1 > log/$0-$1.txt 2>&1; bash sheet.sh $0-$1 2>/dev/null; echo "$0-$1" >> log/done'
