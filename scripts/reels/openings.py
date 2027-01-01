# The videos with the finished drawing from the first frame (-v2): question on screen, opening sentence, points, camera. The drawings are in pages/<name>.page.txt (one file per video, after _pre.page.txt).
# python3 openings.py  -> adds "<name>2" to questions.json and videos.json, and cast/<name>.json (the guide character of the old video).
# lines: the question, {word} gets the accent color and a small jump when it is said. points: (id, how, words). cam: [seconds into the sentence, x, y, zoom, (duration)] on the 600 x 800 board. pre: the same during the question, in seconds of the video.
import json, glob, gzip, os, re, subprocess
F=[300,400,1]
V={
"billion":dict(dark="#05060F",music="2-modern",hi="#FFD23F",lines=["How rich is a","{billionaire},","{really?}"],cast="billion-n",opening="Every dot here is a million dollars.",
 points=[("one","glow","This golden dot is one million dollars."),("one","glow","Counting it, a dollar a second, takes about twelve days."),("all","circle","A billion is all thousand of these dots."),("yr","circle","Counting those takes about thirty-two years."),("one","glow","What would you do with just this one dot?")],
 cam={1:[[.05,300,410,2.3]],2:[[1.4,300,410,1.7]],3:[[.1,*F,.9]],4:[[.05,300,200,1.4],[.9,*F]],5:[[.1,300,410,1.9]]},color={"million":"#FFD23F","billion":"#FFD23F","twelve":"#7FE9FF","thirty-two":"#7FE9FF"}),
"birthday":dict(dark="#0B0724",hi="#FFD23F",lines=["How many people","until {two share}","a {birthday?}"],cast="birthday-l",opening="Way fewer than you think.",
 points=[("day","glow","There are three hundred sixty-five possible birthdays."),("p5","circle","But with twenty-three people, it's already a coin flip."),("p16","circle","Because everyone pairs with everyone: two hundred fifty-three pairs."),("sure","glow","With seventy people, it's almost certain."),("sure","glow","Who shares your birthday?")],
 cam={1:[[.05,300,330,1.4],[1.8,*F]],2:[[.05,500,430,1.6],[1.5,300,470,1.1]],3:[[.05,300,470,1.7],[1.9,*F]],4:[[.05,300,470,1.9],[1.3,300,470,1.1]],5:[[.05,300,470,1.6]]},color={"twenty-three":"#FFD23F","seventy":"#FFD23F","coin flip":"#FF7AB8"}),
"dog":dict(dark="#2A1420",hi="#FF7AB8",lines=["Does {my dog}","{really} love","me?"],cast="dog-g",opening="Look into its eyes for a moment.",
 points=[("eye","circle","When your dog gazes at you, something happens."),("lv","glow","In one study, both had more oxytocin, the bonding hormone."),("wolf","glow","With wolves raised by people, that did not happen."),("tag","glow","Science can't measure love, but the bond is real."),("tail","glow","What does yours do when you come home?")],
 cam={1:[[.05,300,385,1.9],[2,*F]],2:[[1.4,300,560,1.3]],3:[[.05,170,200,1.9],[1.9,*F]],4:[[.05,300,620,1.6],[1.9,*F]],5:[[.05,500,660,1.6],[1.5,*F]]},color={"oxytocin":"#FF7AB8","wolves":"#A9B8E6","real":"#FFD23F"}),
"doors":dict(dark="#1A1046",hi="#FFD23F",lines=["Three doors.","Do you","{switch?}"],cast="doors-q",opening="One prize, two goats, and you choose first.",
 points=[("knob0","circle","You pick this one: a one in three chance."),("bracket","glow","So two in three is over here."),("goat","glow","The host knows, and always opens a goat."),("knob1","circle","Now the whole two in three sits behind this door."),("arrow","glow","Do you switch, or do you stay?")],
 cam={1:[[.05,130,480,1.6],[1.9,*F]],2:[[.05,400,330,1.4],[1.4,*F]],3:[[.05,480,560,1.8],[1.9,*F]],4:[[.05,300,480,1.6],[2,*F]],5:[[.05,110,270,1.6],[1.2,*F]]},color={"one in three":"#FF7A7A","two in three":"#FFD23F","goat":"#FFF3D0"}),
"faster":dict(dark="#07040F",music="3-cinematic",hi="#7FE9FF",lines=["Why does","every year","feel {faster?}"],cast="faster-i",opening="Here is a whole life as one ribbon.",
 points=[("y5","glow","At five, one year is a fifth of your life."),("y50","circle","At fifty, a year is just one fiftieth."),("long","glow","New memories stretch a year; routine shrinks it."),("y8","glow","It's a popular idea, not a proven law."),("y8","circle","Which year of your life felt the longest?")],pre=[[0,300,700,1.5],[.15,430,470,1.9,.9],[.9,280,290,2,.8],[1.5,150,110,2.3,.9]],
 cam={1:[[.05,400,470,1.8],[2,*F]],2:[[.05,170,110,2.3],[1.9,*F]],3:[[.05,290,320,1.8],[2,*F]],4:[[.8,340,380,1.25]],5:[[.05,*F],[.6,340,380,1.6]]},color={"fifth":"#FFD23F","fiftieth":"#FF7AB8","stretch":"#7DF5B5"}),
"ex":dict(dark="#06302E",hi="#FF7AB8",lines=["Why can't I","stop {thinking}","about {my ex?}"],cast="ex-d",opening="Think of your mind as a field of grass.",
 points=[("step","circle","Every thought about them walks down this path."),("turn","glow","The more you walk it, the easier it gets."),("heart","glow","In one small study, an ex's photo lit up craving areas."),("np","glow","New paths take time, but the old one slowly fades."),("star","glow","Where does your new path go?")],
 cam={1:[[.05,230,600,1.7],[1.8,*F]],2:[[.05,310,560,1.5],[1.6,*F]],3:[[.05,410,390,1.7],[2,*F]],4:[[.05,170,430,1.5],[1.9,*F]],5:[[.05,130,280,1.7]]},color={"craving":"#FF7AB8","New paths":"#4FF5CC","new path":"#4FF5CC"}),
"five":dict(dark="#B8467F",hi="#FFD23F",lines=["What if","I saved","{$5 a day?}"],cast="five-g",opening="Let's look forty years ahead.",
 points=[("coin","glow","Five dollars a day is about eighteen hundred a year."),("b40","circle","After forty years, you've put in seventy-three thousand."),("g40","glow","At seven percent, which nobody can promise: over three hundred fifty thousand."),("ten","glow","More than half comes in the last ten years."),("coin","glow","What is your five dollars a day?")],
 cam={1:[[.05,230,600,1.6],[1.9,*F]],2:[[.05,480,720,1.7],[1.9,*F]],3:[[.1,300,560,1.15],[2.2,480,300,1.5]],4:[[.05,*F],[1,500,480,1.35]],5:[[.05,110,420,1.9]]},color={"seventy-three":"#7FD8FF","three hundred fifty thousand":"#FFD23F","last ten years":"#FF9ACB"}),
"friends":dict(dark="#0D0722",hi="#FF7AB8",lines=["Why do my friends","have {more friends}","than {me?}"],cast="friends-p",opening="Don't worry, it happens to almost everyone.",
 points=[("f0","circle","This is you, with three friends."),("pop","glow","This one has fourteen."),("f7","circle","Popular people are on almost everybody's list."),("w0","glow","So for most people, their friends' average is higher."),("pop","glow","Who is this in your group?")],
 cam={1:[[.05,300,690,1.9],[1.6,*F]],2:[[.05,300,475,1.6]],3:[[.05,*F],[1.2,300,300,1.4]],4:[[.05,*F],[1.5,300,660,1.5]],5:[[.05,300,475,1.5]]},color={"three friends":"#FFD23F","fourteen":"#FF7AB8","Popular":"#FF7AB8"}),
"happy":dict(dark="#C2506F",hi="#FFD23F",lines=["Can {money}","buy","{happiness?}"],cast="happy-d",opening="Scientists argued about this for years.",
 points=[("s3","glow","Going from too little to enough helps a lot."),("joy","glow","For most people, happiness kept rising with income."),("sad","circle","The unhappiest group stopped near a hundred thousand a year."),("a3","glow","And each step up takes about twice the money."),("joy","glow","What would you buy to feel happier?")],
 cam={1:[[.05,220,690,1.5],[1.8,*F]],2:[[.05,500,260,1.6],[1.9,*F]],3:[[.05,300,440,1.8],[2.1,*F]],4:[[.05,200,660,1.5],[1.3,480,360,1.4,.9]],5:[[.05,500,250,1.7]]},color={"rising":"#FFE27A","unhappiest":"#BFE0FF","twice":"#FFE27A"}),
"dates":dict(dark="#0E0626",music="1-acoustic",hi="#FF7AB8",lines=["How many people","should I {date} before","I {settle down?}"],cast="dates-c",opening="Imagine you get twelve chances at love.",
 points=[("h2","circle","The first four are just for looking, no picking yet."),("h4","glow","The best of them becomes your benchmark."),("h8","circle","Then you take the first one who beats it."),("h10","glow","It finds the very best only four times in ten."),("h12","glow","Which number are you on?")],
 cam={1:[[.05,300,690,1.5],[2,*F]],2:[[.05,360,570,1.8],[1.6,*F]],3:[[.05,300,480,1.3],[1.1,480,300,1.8]],4:[[.05,160,200,1.7],[1.9,*F]],5:[[.05,430,130,1.6]]},color={"first four":"#7FD8FF","benchmark":"#7FD8FF","beats":"#FFD23F","four times in ten":"#FFD23F"}),
"insta":dict(dark="#0A0420",hi="#FF7AB8",lines=["How does","{Instagram} know","what {I want?}"],cast="insta-p",opening="It never reads your mind, it counts dots.",
 points=[("e0","glow","Every second you watch drops a dot."),("e1","glow","Every like drops another one."),("e2","glow","Sending it to a friend counts a lot."),("core","glow","Together, your dots draw what you love."),("core","circle","What shape would yours make?")],
 cam={1:[[.05,160,340,1.8],[1.6,*F]],2:[[.05,450,380,1.8],[1.4,*F]],3:[[.05,170,640,1.8],[1.5,*F]],4:[[.05,300,440,1.5],[1.8,*F]],5:[[.05,300,440,1.3]]},color={"watch":"#5FE9FF","like":"#FF7AB8","Sending":"#FFB04F","love":"#FF7AB8"}),
"latte":dict(dark="#3A160A",hi="#FFD23F",lines=["Where does my","{$7 latte}","money go?"],cast="latte-c",opening="Rough numbers, for a typical coffee shop.",
 points=[("a0","circle","Coffee, milk and cup: only about one dollar."),("a1","circle","The people who make it: more than two dollars."),("a2","circle","Rent, machines and bills: almost three dollars."),("a3","circle","The shop often keeps less than one dollar."),("hrt","glow","Would you still pay seven?")],
 cam={1:[[.05,300,700,1.7],[1.9,*F]],2:[[.05,300,620,1.6],[1.9,*F]],3:[[.05,300,470,1.6],[1.9,*F]],4:[[.05,330,340,1.7],[1.8,*F]],5:[[.05,300,330,1.5]]},color={"one dollar":"#FFD23F","two dollars":"#FF9A7A","three dollars":"#C9A8FF"}),
"line":dict(dark="#070516",hi="#FFD23F",lines=["Why is the","{other line}","always {faster?}"],cast="line-e",opening="It's not bad luck, it's math.",
 points=[("me","glow","This is you: three lines, one choice."),("me","circle","Yours is fastest only about one time in three."),("lamp0","circle","So two times out of three, another line wins."),("x2","glow","And you remember the slow days best."),("lamp2","circle","Do you switch, or do you stay?")],
 cam={1:[[.05,300,480,2],[1.6,*F]],2:[[1.6,300,480,1.25]],3:[[.05,*F],[1.2,160,600,1.35]],4:[[.05,300,580,1.9],[1.7,*F]],5:[[.05,440,640,1.4]]},color={"one time in three":"#8CFF9A","two times out of three":"#5FE9FF","slow days":"#FF9A3D"}),
"mirror":dict(dark="#120824",music="1-acoustic",hi="#FFD23F",lines=["Why do I look {better}","in the {mirror} than","in {photos?}"],cast="mirror-b",wide=590,opening="Your mirror shows you a flipped face.",
 points=[("eyeL","circle","You see this one every day, so it feels right."),("eyeR","circle","The photo isn't flipped, so it feels wrong."),("noseR","glow","But that is the face your friends always see."),("noseR","circle","And up close, the lens makes your nose look huge."),("eyeL","glow","Which face do your friends like best?")],
 cam={1:[[.05,150,480,1.8],[1.9,*F]],2:[[.05,450,480,1.8],[1.8,*F]],3:[[.05,450,480,1.4],[1.6,*F]],4:[[.05,450,510,2],[2,*F]],5:[[.05,300,480,1.15]]},color={"right":"#FFD23F","wrong":"#9FB2FF","huge":"#FF7AB8"}),
"night":dict(dark="#3A1580",hi="#FFD23F",lines=["Why do I","{wake up}","at {3 a.m.?}"],cast="night-i",opening="Your sleep moves like waves.",
 points=[("deep","circle","Early in the night, you sink into deep sleep."),("bell","glow","Later the waves get shallow, so little things wake you."),("pk2","circle","Between waves, nearly everyone wakes up a little."),("cloud","glow","Stress or a drink can keep you wide awake."),("moon","glow","What do you think about at three a.m.?")],
 cam={1:[[.05,150,620,1.7],[1.9,*F]],2:[[.05,470,400,1.7],[2,*F]],3:[[.05,270,420,1.6],[1.8,*F]],4:[[.05,300,320,1.9],[1.8,*F]],5:[[.05,420,220,1.5]]},color={"deep sleep":"#7FD8FF","shallow":"#FFD23F","wide awake":"#FF8A6A"}),
"scroll":dict(dark="#1A0838",hi="#FF7AB8",lines=["Why can't","I stop","{scrolling?}"],cast="scroll-f",opening="Your phone works a bit like a slot machine.",
 points=[("mid","circle","Most of what you see is just okay."),("top","circle","You never know what the next pull brings."),("star","glow","Then one is perfect, so you pull again."),("dn1","glow","And the feed has no end to stop you."),("top","glow","How many swipes ago did you want to stop?")],
 cam={1:[[.05,256,470,1.6],[1.6,*F]],2:[[.05,460,380,1.7],[1.7,*F]],3:[[.05,256,450,1.5],[1.6,*F]],4:[[.05,256,600,1.5],[1.5,*F]],5:[[.05,*F],[.9,420,400,1.35]]},color={"just okay":"#9FD8FF","perfect":"#FFD23F","no end":"#FF7AB8"}),
"song":dict(dark="#1A0640",hi="#FFD23F",lines=["Why do {songs}","get {stuck} in","my {head?}"],cast="song-a",opening="Your brain is stuck on one little loop.",
 points=[("arc","glow","It keeps one short, catchy piece, like this."),("hop","circle","It reaches the end and jumps right back."),("w4","glow","About nine in ten people get this every week."),("bub","glow","In one study, chewing gum made it come back less."),("label","glow","Which song is stuck in yours?")],
 cam={1:[[.05,470,450,1.9],[1.7,*F]],2:[[.05,500,440,1.7],[1.8,*F]],3:[[.05,300,200,1.3],[1.8,*F]],4:[[.05,240,560,1.6],[2,*F]],5:[[.05,290,500,1.6]]},color={"catchy":"#FFD23F","nine in ten":"#FFD23F","chewing gum":"#FF9AD0"}),
"voice":dict(dark="#16063A",hi="#4FF0E0",lines=["Why do I","{hate}","{my own voice?}"],cast="voice-o",opening="You have never heard it like others do.",
 points=[("ear","glow","Your voice reaches your ears through the air."),("bone","glow","And through your bones, which adds a deep sound."),("mic","circle","A recording only catches the part in the air."),("bars","circle","So it sounds thinner, but others know it that way."),("mouth","glow","Do your friends like your voice?")],
 cam={1:[[.05,150,330,1.7],[1.8,*F]],2:[[.05,220,470,1.9],[1.9,*F]],3:[[.05,460,620,1.7],[1.8,*F]],4:[[.05,470,690,1.9],[1.7,*F]],5:[[.05,290,440,1.6]]},color={"air":"#7FE9FF","bones":"#FFB04F","thinner":"#7FE9FF"}),
"cuba":dict(dark="#06205E",wide=580,music="4-sober",hi="#5FF5B5",lines=["Why is everyone","{talking about}","{Cuba?}"],cast="cuba-n",opening="Here is the story behind the headlines.",
 points=[("route","glow","Cuba is only about ninety miles from Florida."),("ship1","circle","Last year, the US blocked most oil, and the lights kept going out."),("hav","circle","On December twenty-eighth, US jets hit a navy shipyard in Havana."),("us","glow","Washington calls its drones a threat; Cuba says they were defensive."),("talk","glow","Cuba cut ties, but says talks are possible."),("cub","glow","What would you ask about it?")],
 cam={1:[[.05,190,480,2],[2,*F]],2:[[.05,300,620,1.3],[2.2,*F]],3:[[.05,160,540,2],[2.3,*F]],4:[[.05,420,340,1.5],[1.8,420,500,1.5]],5:[[.05,*F]],6:[[.1,420,440,1.25]]},color={"ninety miles":"#FFD23F","oil":"#FFD23F","Cuba":"#5FF5B5"}),
}
W=os.path.dirname(os.path.abspath(__file__)); rd=lambda f:open(os.path.join(W,f)).read(); PG="pages"; os.makedirs(W+"/cast",exist_ok=True)
def page(n):
    f=lambda x:next(rd(f"{PG}/{x}{e}") for e in (".page.txt",) if os.path.exists(f"{W}/{PG}/{x}{e}")).strip()
    return f("_pre").replace("%BG%",V[n]["dark"]),f(n)
if __name__=="__main__":
    Q=json.loads(rd("questions.json")); D=json.loads(rd("videos.json")); T=re.search(r'^TAIL = "(.*)"$',rd("topics.py"),re.M).group(1)
    for n,v in V.items():
        q=D[n]["q"]; P=v["points"]; N=len(P)-1; num=["","one","two","three","four","five","six"][N+1]; head,body=page(n)
        tail=T.replace("25-second","20-second").replace("at most 14 words","at most 10 words" if N==4 else "at most 13 words").replace("exactly 5 points",f"exactly {N+1} points").replace("the fifth is","the last one is")
        if n=="cuba": tail=tail.replace("No words or numbers written on it at all.","No words on it except the three place names.")
        ask=f"{q} Your opening sentence, word for word and nothing before or after it: {v['opening']} There are {N} stages. Write the page in one go with exactly this content (doctype, facts and layout comments, a head with the charset and this style and script, then the body), and after it, at the very end of the body, {N-1} empty divs with the ids "+", ".join(f"go{i}" for i in range(2,N+1))+f": {head} {body} The page starts at show(1), which is the first stage: say point 1. "+" ".join(f"Then fill go{i} with a script that only calls show({i}) and say "+(f"point {i}." if i<N else f"points {i}, {i+1}.") for i in range(2,N+1))
        ask+=f" A stage must never be on the board early. Change nothing else on the page. The {num} points, in this order: "+"; ".join(f"{i+1}. (#{a}) {t}" for i,(a,h,t) in enumerate(P))+" Point at "+", ".join(f"#{a} with {'a circle' if h=='circle' else 'glow'} (point {i+1})" for i,(a,h,t) in enumerate(P))+", never with a label. Use the exact words of the points."+tail
        Q[n+"2"]={"ask":ask}
        L=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f"{W}/ask/{D[n]['ask']}.mp3"])); full=" ".join(v["lines"]); tot=len(re.sub(r"[{}]","",full)); html="";pos=0
        for l in v["lines"]:
            h=""
            for part in re.split(r"(\{[^}]*\})",l):
                w=part.strip("{}"); h+=f'<span data-at="{max(.15,L*.92*pos/tot):.2f}" style="color:{v["hi"]}">{w}</span>' if part.startswith("{") else part; pos+=len(w)
            html+=f"<div>{h}</div>"; pos+=1
        hook={"dark":v["dark"],"wide":v.get("wide",660),"fade":80,"html":html,"color":v["color"],"cam":{str(k):c for k,c in v["cam"].items()}}
        if "pre" in v: hook["pre"]=v["pre"]
        D[n+"2"]={**D[n],"speed":16,"music":v.get("music") or D[n]["music"],"rate":1.1,"hook":hook}
        c=f"{W}/cast/{n}.json"
        if not os.path.exists(c):
            f=next(x for x in glob.glob(f"{W}/takes/{v['cast']}/rec.json*")); rec=json.load(gzip.open(f) if f.endswith("gz") else open(f))
            json.dump(next(e for e in rec["rec"] if "choreo" in e["url"] and '"character"' in (e["body"] or "")),open(c,"w"))
    json.dump(Q,open(f"{W}/questions.json","w"),ensure_ascii=False,indent=1); json.dump(D,open(f"{W}/videos.json","w"),ensure_ascii=False,indent=1); print(len(V),"ready")
