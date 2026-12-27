# beep starts in the sound vs caption changes in the picture
import subprocess,sys,numpy as np
f=sys.argv[1]
a=np.frombuffer(subprocess.run(["ffmpeg","-v","error","-i",f,"-ac","1","-ar","24000","-f","f32le","-"],capture_output=True).stdout,np.float32)
w=240; k=len(a)//w; seg=a[:k*w].reshape(k,w)*np.hanning(w); sp=np.abs(np.fft.rfft(seg,2400)); tone=sp[:,88]/(sp.sum(1)+1e-3)*(sp[:,88]>1)
on=tone>0.02; beeps=[i/100 for i in range(3,k-20) if on[i] and not on[max(0,i-30):i].any() and on[i:i+20].mean()>.9]
v=np.frombuffer(subprocess.run(["ffmpeg","-v","error","-i",f,"-vf","crop=1000:130:40:215,scale=250:32,format=gray","-f","rawvideo","-"],capture_output=True).stdout,np.uint8).reshape(-1,32,250).astype(float)
d=np.abs(np.diff(v,axis=0)).mean((1,2)); caps=[(i+1)/30 for i in range(1,len(d)) if d[i]>4]
print("beeps",beeps); print("captions",[round(c,2) for c in caps])
for b in beeps: c=min(caps,key=lambda c:abs(c-b)); print(f"beep {b:.2f}  caption {c:.2f}  difference {(c-b)*1000:+.0f} ms")
