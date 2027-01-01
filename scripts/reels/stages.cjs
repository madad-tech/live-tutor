// node stages.cjs name ... : every stage of a page -> out/pg-<name>.jpg, and its script errors
const {chromium}=require("playwright"),fs=require("fs"),{execFileSync}=require("child_process"),D=__dirname;fs.mkdirSync(D+"/out",{recursive:true});
(async()=>{const b=await chromium.launch();await Promise.all(process.argv.slice(2).map(async n=>{const p=await b.newPage({viewport:{width:600,height:800}});p.on("pageerror",e=>console.log(n,"ERR",e.message));p.on("console",m=>m.type()==="error"&&console.log(n,m.text().slice(0,200)));
await p.setContent("<!DOCTYPE html><html><head><meta charset=utf-8>"+fs.readFileSync(D+"/pages/_pre.page.txt","utf8").replace("%BG%","#05060F")+"</head><body>"+fs.readFileSync(`${D}/pages/${n}.page.txt`,"utf8")+"</body></html>");
const N=4+(n=="cuba");const f=[];for(let s=1;s<=N;s++){await p.evaluate(s=>show(s),s);await p.waitForTimeout(s==4?2000:900);const o=`${D}/out/pg-${n}-${s}.png`;await p.screenshot({path:o});f.push("-i",o)}
execFileSync("ffmpeg",["-v","error","-y",...f,"-filter_complex",`hstack=${N},scale=${N*330}:-1`,"-frames:v","1",`${D}/out/pg-${n}.jpg`]);}));await b.close()})()
