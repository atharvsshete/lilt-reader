const $ = id => document.getElementById(id);
const backgrounds = document.querySelectorAll('input[name="theme"]');
function applyBackground(value) {
  const selected = Array.from(backgrounds).find(input=>input.value===value) || backgrounds[0];
  selected.checked=true;
  document.documentElement.dataset.theme=selected.value;
}
applyBackground(localStorage.background);
$("themes").onchange = event=>{
  applyBackground(event.target.value);
  localStorage.background=event.target.value;
};
window.addEventListener("storage",event=>{
  if(event.key==="background" || event.key===null) applyBackground(event.newValue);
});
const form = document.querySelector("form");
const audio = new Audio();
document.body.append(audio);
let frame, words=[], wordIndex=-1;
function trackWord() {
  cancelAnimationFrame(frame);
  const node=parts[index]?.firstChild;
  if(!node || !audio.duration || !words.length) return;
  const position=audio.currentTime/audio.duration * words.at(-1).end;
  const next=words.findIndex(w=>w.end>position);
  if(next!==wordIndex && next>=0) {
    const range=new Range();
    range.setStart(node,words[next].start);
    range.setEnd(node,words[next].stop);
    CSS.highlights.set("lilt-word",new Highlight(range));
    wordIndex=next;
    const rect=range.getBoundingClientRect();
    if(rect.bottom>innerHeight-$("status").parentNode.offsetHeight-50 || rect.top<document.querySelector("header").offsetHeight+8)
      window.scrollBy(0,rect.top-innerHeight*.4);
  }
  if(!audio.paused) frame=requestAnimationFrame(trackWord);
}
audio.onplaying=()=>{
  let end=0;
  words=Array.from(parts[index].textContent.matchAll(/\S+/gu),match=>{
    const token=match[0];
    end+=2+Math.sqrt(token.length)*2+(/[,:;.!?]$/.test(token)?2:0);
    return {start:match.index,stop:match.index+token.length,end};
  });
  trackWord();
};
const status = message => $("status").textContent = message;
const segmenter = new Intl.Segmenter("en",{granularity:"sentence"});
const clean = text => text.replace(/\s+/g," ").trim();
let parts = [], index = 0, playing = false, generation = 0, port, serial = 0;
let currentURL, pdfJob = 0, note = "";
const pending = new Map(), cache = new Map();
const names="Avery Ellis June Rowan Max Hazel Iris Felix Nina Leo Ada Oliver Bea Clara Kit Hugo".split(" ");
const speakers=[0,7,18,39,108,240,510,872,0,3,9,16,34,51,72,101];
names.forEach((name,n)=>$("voice").add(new Option(name+" · "+(n+1),n)));

for(const rate of [.5,.75,.9,1,1.1,1.25,1.5,1.75,2,2.5]) $("speed").add(new Option(rate+"×",rate));
$("speed").value = localStorage.speed || "1";
$("voice").value = localStorage.voice2 || "0";
$("speed").onchange = () => {
  localStorage.speed = $("speed").value;
  audio.playbackRate = Number($("speed").value);
};
$("voice").onchange = () => {
  document.querySelector("#browse b").textContent=names[$("voice").value];
  localStorage.voice2 = $("voice").value;
  cache.clear();
  seek(index);
};

function synth(i, speaker=Number($("voice").value),download=false) {
  if(cache.has(i)) return cache.get(i);
  const pack=Number(speaker>=8);
  if(!port){
    port=new Worker("speech.js");
    port.onmessage=({data:{id,audio,error,missing}})=>{
      const task=pending.get(id);
      if(!task) return;
      pending.delete(id);
      if(missing) task.reject(Error("Download the "+(task.pack?"UK":"US")+" pack first."));
      else if(error) task.reject(Error(error));
      else task.resolve(new Blob([audio],{type:"audio/wav"}));
    };
    port.onerror=e=>{
      for(const task of pending.values()) task.reject(Error(e.message));
      pending.clear();
      port.terminate();
      port=null;
      cache.clear();
    };
  }
  const job=new Promise((resolve,reject)=>{
    const id=++serial;
    pending.set(id,{resolve,reject,pack});
    port.postMessage({id,text:i===null ? "The morning sun warmed the garden, and a breeze moved through the trees." : parts[i].textContent.trim(),speaker:speakers[speaker],pack,download});
  });
  if(i!==null) cache.set(i,job);
  job.catch(()=>{if(cache.get(i)===job) cache.delete(i)});
  return job;
}
function offerDownload(button,error,retry){
  if(!error.message.startsWith("Download the ")) return;
  button.textContent="Download "+(error.message.includes("UK")?"UK · 77":"US · 78")+" MB from Hugging Face";
  button.hidden=false;
  button.onclick=()=>{button.hidden=true;retry()};
}
function controls(message) {
  $("play").innerHTML = icon(playing ? "pause" : "play");
  $("play").setAttribute("aria-label",playing ? "Pause" : "Play");
  status(message || [note, (index+1)+" / "+parts.length, playing ? "Reading" : "Paused"].filter(Boolean).join(" · "));
}
function reset() {
  $("download").hidden=true;
  cancelAnimationFrame(frame);
  CSS.highlights.delete("lilt-word");
  wordIndex=-1;
  generation++;
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  if(currentURL) URL.revokeObjectURL(currentURL);
  currentURL = null;
}
async function speak(download=false) {
  $("download").hidden=true;
  const token = ++generation;
  playing = true;
  controls(download ? "Downloading and verifying voice…" : currentURL ? "" : "Preparing speech…");
  try {
    if(!currentURL) {
      const blob = await synth(index,undefined,download);
      if(token !== generation) return;
      currentURL = URL.createObjectURL(blob);
      audio.src = currentURL;
    }
    audio.playbackRate = Number($("speed").value);
    await audio.play();
    if(token !== generation) return;
    controls();
    if(index+1<parts.length) synth(index+1).catch(()=>{});
  } catch(e) {
    if(token !== generation) return;
    playing = false;
    cache.delete(index);
    reset();
    offerDownload($("download"),e,()=>speak(true));
    controls(e.name==="NotAllowedError" ? "Press Play to allow audio." : e.message);
  }
}
function seek(i,run=playing) {
  if(!parts.length) return;
  reset();
  parts[index]?.classList.remove("active");
  index = Math.max(0, Math.min(parts.length-1,i));
  for(const key of cache.keys()) if(key!==index && key!==index+1) cache.delete(key);
  const el = parts[index];
  el.classList.add("active");
  el.scrollIntoView({block:"center"});
  document.querySelector("progress").value = (index+1)/parts.length;
  playing = run;
  controls();
  if(run) speak();
}
audio.onended = ()=>{
  if(!playing || !audio.ended) return;
  if(index+1<parts.length) seek(index+1);
  else { playing=false; reset(); controls("Finished · Press Play to restart"); index = parts.length; parts.at(-1).classList.remove("active"); }
};
$("play").onclick = ()=>{
  if(!parts.length) return;
  if(index===parts.length) { parts.at(-1).classList.remove("active"); seek(0,true); return; }
  if(!playing) return speak();
  playing=false;
  generation++;
  audio.pause();
  controls();
};
$("prev").onclick = ()=>seek(index-1);
$("next").onclick = ()=>seek(index+1);
document.onkeydown = e=>{
  if(document.querySelector("dialog").open || e.target.matches("input,select,button") || e.ctrlKey || e.altKey || e.metaKey) return;
  const action = {" ":"play",ArrowLeft:"prev",ArrowRight:"next"}[e.key];
  if(action) { e.preventDefault(); $(action).click(); }
};
$("body").onclick = e=>{
  if(e.target.matches("span") && getSelection().isCollapsed) seek(parts.indexOf(e.target),true);
};
function render(title,blocks,selected="",notice="") {
  reset();
  cache.clear();
  playing=false;
  index=0;
  parts=[];
  note=notice;
  $("body").replaceChildren();
  $("title").textContent=title;
  document.title=title+" · Lilt";
  form.hidden=true;
  const text = blocks.map(clean).filter(Boolean).join("\n");
  const start = selected ? text.replace(/\n/g," ").indexOf(clean(selected)) : 0;
  const content = start<0 ? clean(selected) : text;
  let first=0, offset=0;
  for(const line of content.split("\n")) {
    const p = document.createElement("p");
    const cut = start-offset;
    const sections = cut>0 && cut<line.length ? [line.slice(0,cut),line.slice(cut)] : [line];
    for(const section of sections) {
      for(const {segment} of segmenter.segment(section)) {
        let rest=segment;
        while(rest) {
          let n=Math.min(320,rest.length);
          if(rest.length>n && rest.lastIndexOf(" ",n)>100) n=rest.lastIndexOf(" ",n)+1;
          const value=rest.slice(0,n);
          if(value.trim()) {
            const span=document.createElement("span");
            span.textContent=value;
            if(offset<=start) first=parts.length;
            parts.push(span);
            p.append(span);
          } else p.append(value);
          rest=rest.slice(n);
          offset+=n;
        }
      }
    }
    offset++;
    $("body").append(p);
  }
  if(parts.length) seek(first,true);
  else { form.hidden=false; controls("No readable text found. Scanned pages need OCR first."); }
}
async function loadPDF(getData,name) {
  const job=++pdfJob;
  reset();
  playing=false;
  parts=[];
  $("body").replaceChildren();
  $("title").textContent="";
  controls("Opening PDF…");
  let doc;
  try {
    const pdf=await import("./vendor/pdf.min.mjs");
    pdf.GlobalWorkerOptions.workerSrc=browser.runtime.getURL("vendor/pdf.worker.min.mjs");
    doc=await pdf.getDocument({data:await getData(),isEvalSupported:false,useSystemFonts:true}).promise;
    const blocks=[];
    let blank=0;
    for(let i=1;i<=doc.numPages;i++) {
      if(job!==pdfJob) return;
      status("Reading page "+i+" of "+doc.numPages);
      const page=await doc.getPage(i);
      const {items}=await page.getTextContent();
      const line=items.map(item=>(item.str||"")+(item.hasEOL?"\n":" ")).join("").replace(/-\s*\n(?=[a-z])/g,"").trim();
      if(line) blocks.push(line);
      else blank++;
      page.cleanup();
    }
    if(job===pdfJob) render(name,blocks,"",blank ? blank+" pages without text skipped" : "");
  } catch(e) {
    if(job!==pdfJob) return;
    form.hidden=false;
    status(e.name==="PasswordException" ? "Choose an unlocked PDF." : "Could not open PDF. Save it locally and choose Open PDF.");
  } finally { await doc?.destroy(); }
}
$("file").onchange = e=>{
  const file=e.target.files[0];
  if(file) loadPDF(()=>file.arrayBuffer(),file.name);
  e.target.value="";
};
form.onsubmit = async e=>{
  e.preventDefault();
  const url=new URL($("url").value);
  if(!/^https?:$/.test(url.protocol)) return status("Use an HTTP or HTTPS link.");
  const origins=[url.protocol+"//"+url.hostname+"/*"];
  const granted=await browser.permissions.request({origins}).catch(()=>false);
  if(!granted) return status("Access declined. Choose a local copy instead.");
  await loadPDF(async()=>{
    try {
      const res=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
      if(!res.ok) throw Error();
      return await res.arrayBuffer();
    } finally { await browser.permissions.remove({origins}); }
  },url.pathname.split("/").pop() || "PDF");
};
initVoices();
const source=await browser.runtime.sendMessage(location.hash.slice(1));
if(source?.blocks) render(source.title,source.blocks,source.selected);
else {
  form.hidden=false;
  if(/^https?:/.test(source?.url)) $("url").value=source.url;
  status("Open a PDF or use Lilt on an article tab.");
}

// Preserve the actual selection position, including repeated phrases in PDFs.
let target;
document.addEventListener("selectionchange",()=>{
  const selection=getSelection();
  const range=selection.rangeCount && selection.getRangeAt(0);
  const node=range?.startContainer;
  const i=parts.indexOf(node?.parentElement);
  target=i>=0 && !selection.isCollapsed ? {i,offset:range.startOffset} : null;
  $("from").hidden=!target;
});
$("from").onmousedown=e=>e.preventDefault();
$("from").onclick=()=>{
  if(!target) return;
  let {i,offset}=target;
  getSelection().removeAllRanges();
  const el=parts[i];
  const value=el.textContent;
  if(!value.slice(offset).trim()) i++;
  else if(value.slice(0,offset).trim()) {
    const after=document.createElement("span");
    after.textContent=value.slice(offset);
    el.textContent=value.slice(0,offset);
    el.after(after);
    parts[index]?.classList.remove("active");
    parts.splice(++i,0,after);
    cache.clear();
  }
  seek(i,true);
};

function icon(key){
  const paths={
    wave:"M3 10v4m5-9v14m4-17v20m4-16v12m5-8v4",
    folder:"M2 6q0-2 2-2h6l3 3h7q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM3 10h18",
    paper:"M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8m-8 4h6",
    play:"M6 4L20 12 6 20Z",pause:"M6 5h3v14H6zM15 5h3v14h-3z",
    prev:"M5 5v14M19 5 8 12l11 7Z",next:"M19 5v14M5 5l11 7-11 7Z",
    down:"M6 9l6 6 6-6",close:"M6 6l12 12M6 18 18 6",
    star:"M12 2l3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1Z",
    stop:"M5 5h14v14H5Z", check:"M4 12l5 5L20 6"
  };
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="'+(["play","pause","stop"].includes(key)?"currentColor":"none")+'" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[key]+'"/></svg>';
}
function initVoices(){
  document.querySelectorAll("[data-icon]").forEach(el=>el.innerHTML=icon(el.dataset.icon));
  for(const key of ["prev","next","play"]) $(key).innerHTML=icon(key);
  document.querySelector("#browse b").textContent=names[$("voice").value];
  const dialog=document.querySelector("dialog"), favorites=new Set(JSON.parse(localStorage.favorites2||"[]"));
  const sample=new Audio();
  sample.id="sample";
  document.body.append(sample);
  let token=0, resume=false, active;
  function stop(){
    token++;
    sample.pause();
    if(sample.src) URL.revokeObjectURL(sample.src);
    sample.removeAttribute("src");
    sample.load();
    if(active) active.innerHTML=icon("play");
    active=null;
    $("feedback").textContent="Select a name to use it, or preview with the play button.";
  }
  sample.onended=stop;
  async function preview(n,button,download=false){
    const cancel=active===button;
    stop();
    if(cancel) return;
    active=button;
    const id=token;
    button.innerHTML=icon("stop");
    $("feedback").textContent=download ? "Downloading and verifying voice…" : "Preparing "+names[n]+"…";
    try {
      const blob=await synth(null,n,download);
      if(token!==id) return;
      sample.src=URL.createObjectURL(blob);
      sample.playbackRate=Number($("speed").value);
      await sample.play();
      if(token===id) $("feedback").textContent="Previewing "+names[n];
    } catch(e){ if(token===id){stop(); $("feedback").textContent=e.message;
      const install=document.createElement("button");
      offerDownload(install,e,()=>preview(n,button,true));
      if(install.textContent) $("feedback").replaceChildren(install);
    } }
  }
  function draw(){
    stop();
    const q=$("search").value.trim().toLowerCase().replace(/^(voice\s*|#)/,"");
    const list=$("list");
    list.replaceChildren();
    names.forEach((name,n)=>{
      if($("saved").ariaPressed==="true" && !favorites.has(n)) return;
      if(q && !name.toLowerCase().includes(q) && String(n+1)!==q) return;
      const row=document.createElement("div");
      row.className="row";
      const current=n===Number($("voice").value);
      if(current) row.classList.add("chosen");
      row.innerHTML='<button aria-label="Preview '+name+'">'+icon("play")+'</button><button class="pick">'+name+' <small>'+(n<8?'US':'UK')+' #'+(n+1)+'</small>'+(current?icon("check"):"")+'</button><button aria-label="Favorite '+name+'" aria-pressed="'+favorites.has(n)+'">'+icon("star")+'</button>';
      const [listen,pick,star]=row.children;
      listen.onclick=()=>preview(n,listen);
      pick.onclick=()=>{
        if(!current){$("voice").value=n;$("voice").onchange();}
        dialog.close();
      };
      star.onclick=()=>{
        if(favorites.has(n)) favorites.delete(n); else favorites.add(n);
        localStorage.favorites2=JSON.stringify([...favorites]);
        star.ariaPressed=String(favorites.has(n));
        if($("saved").ariaPressed==="true") draw();
      };
      list.append(row);
    });
    if(!list.children.length) list.textContent=q?"No matching voices.":"Star a voice to save it here.";
    list.scrollTop=0;
  }
  $("browse").onclick=()=>{
    resume=playing;
    if(playing) $("play").click();
    $("search").value="";
    $("saved").ariaPressed="false";
    draw();
    dialog.showModal();
    $("list").querySelector(".chosen")?.scrollIntoView({block:"nearest"});
  };
  $("search").oninput=draw;
  $("saved").onclick=()=>{ $("saved").ariaPressed=String($("saved").ariaPressed!=="true");draw(); };
  $("close").onclick=()=>dialog.close();
  dialog.onclose=()=>{stop();if(resume) $("play").click();};
}
