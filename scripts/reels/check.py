# final.py name take : length, loudness, and each sentence as heard (words with times) against the plan
import json,re,subprocess,sys
n,t=sys.argv[1:3]; f=f"out/{n}.mp4"
print("==",n,subprocess.run(f"ffprobe -v error -show_entries stream=codec_name,width,height,duration -of csv=p=0 {f}",shell=True,capture_output=True,text=True).stdout.split())
print(re.findall(r"I: +\S+ LUFS|Peak: +\S+ dBFS",subprocess.run(f"ffmpeg -hide_banner -i {f} -af ebur128=peak=true -f null -",shell=True,capture_output=True,text=True).stderr)[-2:])
r=json.loads(subprocess.run(f"ffmpeg -v error -i {f} -vn -ac 1 -ar 24000 -f wav - | curl -s -m 55 https://api.elevenlabs.io/v1/speech-to-text -H 'xi-api-key: x' -F model_id=scribe_v2 -F language_code=en -F 'file=@-;filename=a.wav'",shell=True,capture_output=True).stdout)
W=[w for w in r["words"] if w["type"]=="word"]
plan=[l.rstrip().split(" ",1) for l in open(f"out/{t}.txt") if re.match(r"\d+\.\d (?!· )",l)]
for s,x in plan:
    c=min(W,key=lambda w:abs(w["start"]-float(s))+(0 if w["text"].lower()[:2]==x.lower()[:2] else .8)); print(f"  caption {float(s):5.1f}  heard {c['start']:5.2f} '{c['text']}'  | {x}")
print("  all heard:",r["text"])
