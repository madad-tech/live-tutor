# hear.py <take>... : each sentence of the voice as made and as heard (ElevenLabs transcription), its length and silences
import sys,json,numpy as np,subprocess,concurrent.futures as cf
J=[]
for n in sys.argv[1:]:
    for t,f in json.load(open(f"voice/{n}.json")).items():
        a=np.frombuffer(open("voice/"+f,"rb").read(),np.int16)/32768; w=240; r=np.sqrt((a[:len(a)//w*w].reshape(-1,w)**2).mean(1)); on=np.where(r>0.006)[0]
        J.append((n,t,f,len(a)/24000,on[0]/100,len(a)/24000-on[-1]/100,np.abs(a).max()))
def tr(j):
    r=subprocess.run(f"ffmpeg -v error -f s16le -ar 24000 -ac 1 -i voice/{j[2]} -f wav - | curl -s -m 50 https://api.elevenlabs.io/v1/speech-to-text -H 'xi-api-key: x' -F model_id=scribe_v2 -F language_code=en -F 'file=@-;filename=a.wav'",shell=True,capture_output=True).stdout
    try: return json.loads(r)["text"]
    except Exception: return "?? "+r[:100].decode()
with cf.ThreadPoolExecutor(5) as ex:
    for j,x in zip(J,ex.map(tr,J)): print(f"{j[0]:9} {j[3]:.1f}s lead {j[4]:.2f} tail {j[5]:.2f} peak {j[6]:.2f} | {j[1]}\n{'':44}| {x}")
