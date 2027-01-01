# python3 verify.py name2-take ... : sentences as written, and the page exactly as written
import sys,re,json,glob
src=open("openings.py").read().split("W=os.path")[0]; exec(src)
nz=lambda s:re.sub(r"\s+","",s.replace("&#36;","$")).replace(";</script>","</script>")
pre=open("pages/_pre.page.txt").read()
for id in sys.argv[1:]:
    n=id.split("-")[0][:-1]; v=V[n]; want=[v["opening"]]+[p[2] for p in v["points"]]; got=[l[3:] for l in open(f"log/{id}.txt").read().split("\n") if l.startswith(" - ")]; got=[re.sub(r"\[\w+\]\s*","",g) for g in got]
    b=lambda s:re.sub(r"[^a-z0-9 ]","",s.lower().replace("’","'"))
    h=nz(open(glob.glob(f"takes/{id}/*.html")[0]).read()) if glob.glob(f"takes/{id}/*.html") else ""
    parts=re.findall(r"<svg.*?</svg>|<script>.*?</script>|<style>.*?</style>",pre.replace("%BG%",v["dark"])+open(f"pages/{n}.page.txt").read(),re.S); bad=[i for i,p in enumerate(parts) if nz(p) not in h]
    print(id,"WORDS ok" if [*map(b,want)]==[*map(b,got)] else "WORDS "+str([g for g in got if b(g) not in map(b,want)])+" missing "+str([w for w in want if b(w) not in map(b,got)]),"| PAGE ok" if not bad else f"| PAGE differs in parts {bad}", "| ERR" if "ERR" in open(f"log/{id}.txt").read() else "")
