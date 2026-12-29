# bash q.sh "name take" ... : records takes, four at a time. The spoken sentences go to log/<name>-<take>.txt, log/done lists the finished ones
cd "$(dirname "$0")"; mkdir -p log; printf '%s\n' "$@" | xargs -P 4 -L 1 sh -c 'timeout 300 node rec.cjs $0 $1 > log/$0-$1.txt 2>&1; bash sheet.sh $0-$1 2>/dev/null; echo "$0-$1" >> log/done'
