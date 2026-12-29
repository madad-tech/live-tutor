# view.sh a b c -> all.jpg
i=""; f=""; k=0; for q in "$@"; do [ -f takes/$q.jpg ] || bash sheet.sh $q; i="$i -i takes/$q.jpg"; f="$f[$k]pad=1960:350[v$k];"; k=$((k+1)); done
for j in $(seq 0 $((k-1))); do f="$f[v$j]"; done; ffmpeg -v error -y $i -filter_complex "${f}vstack=$k,scale=1400:-1" all.jpg
