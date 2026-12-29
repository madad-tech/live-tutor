# keep.py <take>... : makes a chosen take ready for the repository: takes the voice, review and card-picture answers and the screenshots out, and packs it (rec.json.gz)
import glob,gzip,json,os,sys
for t in sys.argv[1:]:
    f=f"takes/{t}/rec.json"; r=json.load(open(f)); n=len(r["rec"])
    r["rec"]=[e for e in r["rec"] if not any(x in e["url"] for x in ("/api/tts","/api/review","/api/lessons?pic"))]
    gzip.GzipFile(f+".gz","wb",mtime=0).write(json.dumps(r,separators=(",",":")).encode()); os.remove(f)
    for p in glob.glob(f"takes/{t}/*.png")+glob.glob(f"takes/{t}/*.html"): os.remove(p)
    print(t,n,"->",len(r["rec"]),"answers",os.path.getsize(f+'.gz')//1024,"KB")
