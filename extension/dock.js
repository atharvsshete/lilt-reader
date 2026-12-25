"use strict";
const $=id=>document.getElementById(id);
const port=browser.runtime.connect({name:location.hash.slice(1)});
const send=data=>port.postMessage(data);
const audio=new Audio();
const names="Avery Ellis June Rowan Max Hazel Iris Felix Nina Leo Ada Oliver Bea Clara Kit Hugo".split(" ");
const speakers=[0,7,18,39,108,240,510,872,0,3,9,16,34,51,72,101];
let worker,serial=0,revision=0,part,playing=false,frame,url;
const pending=new Map(),cache=new Map();
const rates=[.5,.75,.9,1,1.1,1.25,1.5,1.75,2,2.5];
let rawVoice=Number(localStorage.voice2);
let voice=Number.isInteger(rawVoice) && rawVoice>=0 && rawVoice<names.length ? rawVoice : 0;
let savedFavs=[];
try {
  const parsed=JSON.parse(localStorage.favorites2||"[]");
  if(Array.isArray(parsed)) savedFavs=parsed.filter(n=>Number.isInteger(n) && n>=0 && n<names.length);
} catch {}
const favorites=new Set(savedFavs);
function voices(){
  $("voice").replaceChildren();
  for(const saved of [true,false]) names.forEach((name,i)=>{
    if(favorites.has(i)===saved) $("voice").add(new Option((saved?"★ ":"")+name+" · "+(i<8?"US":"UK"),i));
  });
  $("voice").value=voice;
  $("star").ariaPressed=String(favorites.has(voice));
  $("star").textContent=favorites.has(voice)?"★":"☆";
}
voices();
$("star").onclick=()=>{
  if(favorites.has(voice)) favorites.delete(voice);
  else favorites.add(voice);
  localStorage.favorites2=JSON.stringify([...favorites]);
  voices();
};
for(const rate of rates) $("speed").add(new Option(rate+"×",rate));
const savedSpeed=Number(localStorage.speed);
$("speed").value=rates.includes(savedSpeed)?String(savedSpeed):"1";
$("speed").onchange=()=>{
  const v=Number($("speed").value);
  if(Number.isFinite(v) && v>=.5 && v<=2.5){
    localStorage.speed=String(v);
    audio.playbackRate=v;
  }
};
function synth(text,download=false){
  if(cache.has(text)) return cache.get(text);
  if(!worker){
    worker=new Worker("speech.js");
    worker.onmessage=({data})=>{
      const task=pending.get(data.id);
      if(!task) return;
      pending.delete(data.id);
      if(data.missing || data.error) task.reject(data);
      else task.resolve(new Blob([data.audio],{type:"audio/wav"}));
    };
    worker.onerror=()=>{
      for(const task of pending.values()) task.reject({error:"Speech failed to load. Press Play to retry."});
      pending.clear();
      worker.terminate();
      worker=null;
      cache.clear();
    };
  }
  const job=new Promise((resolve,reject)=>{
    const id=++serial;
    pending.set(id,{resolve,reject});
    worker.postMessage({id,text,pack:Number(voice>=8),speaker:speakers[voice],download});
  });
  cache.set(text,job);
  job.catch(()=>{if(cache.get(text)===job) cache.delete(text)});
  return job;
}
function controls(message){
  $("status").textContent=message || (part.index+1)+" / "+part.count+" · "+(playing?"Reading":"Paused");
  $("play").textContent=playing?"Ⅱ":"▶";
  $("play").setAttribute("aria-label",playing?"Pause":"Play");
  $("prev").disabled=!part.index;
  $("next").disabled=part.index+1>=part.count;
  $("play").disabled=!part.text;
}
function stop(reset=true){
  ++revision;
  playing=false;
  cancelAnimationFrame(frame);
  audio.pause();
  if(reset){
    $("download").hidden=true;
    worker?.postMessage({cancel:true,upTo:serial});
    audio.removeAttribute("src");
    audio.load();
    if(url) URL.revokeObjectURL(url);
    url=null;
  }
}
audio.onplaying=()=>{
  cancelAnimationFrame(frame);
  let end=0,last=-1;
  const words=Array.from(part.text.matchAll(/\S+/gu),m=>{
    end+=2+Math.sqrt(m[0].length)*2+(/[,:;.!?]$/.test(m[0])?2:0);
    return {end,word:[m.index,m.index+m[0].length]};
  });
  function track(){
    if(!playing) return;
    const i=words.findIndex(w=>w.end>audio.currentTime/audio.duration*end);
    if(i>=0 && i!==last) send({index:part.index,word:words[i].word});
    last=i;
    frame=requestAnimationFrame(track);
  }
  track();
};
async function speak(download=false){
  if(!part.text) return;
  const token=++revision;
  playing=true;
  $("download").hidden=true;
  controls(download?"Downloading and verifying voice…":"Preparing speech…");
  try{
    if(!url){
      const blob=await synth(part.text,download);
      if(token!==revision) return;
      audio.src=url=URL.createObjectURL(blob);
    }
    audio.playbackRate=Number($("speed").value);
    await audio.play();
    if(token!==revision) return;
    controls();
    if(part.next) synth(part.next).catch(()=>{});
  }catch(e){
    if(token!==revision) return;
    stop();
    if(e.missing || e.downloadFailed){
      $("download").textContent="Download "+(voice<8?"US · 78":"UK · 77")+" MB from Hugging Face";
      $("download").hidden=false;
    }
    controls(e.missing?"Download once. Speech then works offline on this device.":e.name==="NotAllowedError"?"Press Play to allow audio.":e.error||e.message);
  }
}
$("download").onclick=()=>speak(true);
$("voice").onchange=()=>{
  stop();
  cache.clear();
  voice=Number($("voice").value);
  localStorage.voice2=String(voice);
  voices();
  speak();
};
$("play").onclick=()=>{
  if(playing){stop(false);controls()}
  else speak();
};
function seek(delta){
  stop();
  send({seek:part.index+delta});
}
$("prev").onclick=()=>seek(-1);
$("next").onclick=()=>seek(1);
audio.onended=()=>{
  if(!playing || !audio.ended) return;
  if(part.next) seek(1);
  else {stop();controls("Finished")}
};
$("pick").onclick=()=>{
  stop();
  controls("Click the text where you want to start.");
  send({pick:true});
};
$("close").onclick=()=>send({close:true});
const resize=new ResizeObserver(()=>send({height:Math.ceil(document.querySelector("main").getBoundingClientRect().height)}));
port.onMessage.addListener(data=>{
  stop();
  part=data;
  for(const key of cache.keys()) if(key!==part.text && key!==part.next) cache.delete(key);
  document.body.hidden=false;
  resize.observe(document.querySelector("main"));
  if(part.text) speak();
  else controls("No readable text. Try Start here.");
});
port.onDisconnect.addListener(()=>{
  resize.disconnect();
  stop();
  worker?.terminate();
  document.body.hidden=true;
});
