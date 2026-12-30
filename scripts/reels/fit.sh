# fit.sh file.mp4 : a file over 9.9 MB is packed again to about 9.5 MB (two passes, sound untouched)
f=$1; [ $(stat -c%s $f) -le 9900000 ] && exit 0; d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $f); b=$(python3 -c "print(int((9.4e6*8/$d-195000)/1000))"); t=$(mktemp -d)
X="-c:v libx264 -preset slow -b:v ${b}k -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -passlogfile $t/p"
ffmpeg -v error -y -i $f $X -pass 1 -an -f null - && ffmpeg -v error -y -i $f $X -pass 2 -c:a copy -movflags +faststart $t/o.mp4 && ffmpeg -hide_banner -i $t/o.mp4 -i $f -lavfi ssim -an -f null - 2>&1 | grep -o "All:[0-9.]*" && mv $t/o.mp4 $f; ls -la $f | awk '{print $5}'
