# check.py name take : checks final/bayna-<name>.mp4: size, loudness, and each sentence as heard (with times) against the captions
import json,re,subprocess,sys
n,t=sys.argv[1:3]; f=f"final/bayna-{n}.mp4"; sh=lambda c: subprocess.run(c,shell=True,capture_output=True,text=True)
print("==",n,sh(f"ffprobe -v error -show_entries stream=codec_name,width,height,duration -of csv=p=0 {f}").stdout.split(),re.findall(r"I: +\S+ LUFS|Peak: +\S+ dBFS",sh(f"ffmpeg -hide_banner -i {f} -af ebur128=peak=true -f null -").stderr)[-2:])
r=json.loads(sh(f"ffmpeg -v error -i {f} -vn -ac 1 -ar 24000 -f wav - | curl -s -m 55 https://api.elevenlabs.io/v1/speech-to-text -H 'xi-api-key: x' -F model_id=scribe_v2 -F language_code=en -F 'file=@-;filename=a.wav'").stdout)
W=[w for w in r["words"] if w["type"]=="word"]
for l in open(f"out/{t}.txt"):
    if not re.match(r"\d+\.\d (?!· )",l): continue
    s,x=l.rstrip().split(" ",1); c=min(W,key=lambda w:abs(w["start"]-float(s))+(0 if w["text"].lower()[:2]==x.lower()[:2] else .8)); d=c["start"]-float(s); print(f"  caption {float(s):5.1f}  heard {c['start']:5.2f} '{c['text']}'{'  <-- CHECK' if not -.15<d<.9 else ''}  | {x}")
print("  heard:",r["text"])
