importScripts("vendor/speech/ort.wasm.min.js","vendor/speech/piper_phonemize.js");
const base=new URL("vendor/speech/",location.href).href;
// Firefox's Work Offline mode can reject fetch() even for packaged WASM.
// Keep the network fetch untouched for model data and use local XHR for assets.
const networkFetch=self.fetch.bind(self);
self.fetch=(url,options)=>{
  if(!String(url).startsWith(base)) return networkFetch(url,options);
  return new Promise((resolve,reject)=>{
    const request=new XMLHttpRequest();
    request.open("GET",url);
    request.responseType="arraybuffer";
    request.onload=()=>resolve(new Response(request.response,{headers:{
      "Content-Type":url.endsWith(".wasm")?"application/wasm":"application/octet-stream"
    }}));
    request.onerror=()=>reject(Error("Cannot open bundled speech assets."));
    request.send();
  });
};
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=base;
const packs=[
  ["en_US","libritts_r","10bb85e071d616fcf4071f369f1799d0491492ab3c5d552ec19fb548fac13195","en-us",.333],
  ["en_GB","vctk","fc3d92d266b1a6c03af2a38215e0eee430ca7fb360f641d7c3dcb17c7670c0f3","en-gb-x-rp",.5]
];
let session, loaded, dictionary, queue=Promise.resolve(), cancelledUpTo=0;
async function model(pack,download){
  const [locale,name,hash]=packs[pack];
  const url="https://huggingface.co/rhasspy/piper-voices/resolve/main/en/"+locale+"/"+name+"/medium/"+locale+"-"+name+"-medium.onnx";
  const cache=await caches.open("voices-v2");
  let response=await cache.match(url);
  const fresh=!response;
  if(fresh){
    if(!download) return null;
    const ctrl=new AbortController();
    const timer=setTimeout(()=>ctrl.abort(),120000);
    try{
      response=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",signal:ctrl.signal});
    }catch(err){
      const e=Error(err?.name==="AbortError"?"Download timed out. Retry the download.":"Download failed. Check your connection and retry.");
      e.downloadFailed=true;
      throw e;
    }finally{clearTimeout(timer)}
    if(!response.ok){
      const e=Error("Download failed. Check your connection and retry.");
      e.downloadFailed=true;
      throw e;
    }
  }
  const bytes=await response.arrayBuffer();
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  if(Array.from(digest,n=>n.toString(16).padStart(2,"0")).join("")!==hash){
    await cache.delete(url);
    const e=Error("Voice integrity check failed. Retry the download.");
    e.downloadFailed=true;
    throw e;
  }
  if(fresh) await cache.put(url,new Response(bytes));
  return new Uint8Array(bytes);
}

function wav(samples){
  const buffer=new ArrayBuffer(44+samples.length*2), view=new DataView(buffer);
  for(const [offset,label] of [[0,"RIFF"],[8,"WAVEfmt "],[36,"data"]])
    Array.from(label,(c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
  for(const [offset,value] of [[4,buffer.byteLength-8],[16,16],[24,22050],[28,44100],[40,buffer.byteLength-44]])
    view.setUint32(offset,value,true);
  for(const [offset,value] of [[20,1],[22,1],[32,2],[34,16]]) view.setUint16(offset,value,true);
  let peak=.01;
  for(const x of samples) peak=Math.max(peak,Math.abs(x));
  samples.forEach((x,i)=>view.setInt16(44+i*2,x*32000/peak,true));
  return buffer;
}
async function run({id,text,pack,speaker,download}){
  if(id<=cancelledUpTo) return;
  if(!session || loaded!==pack){
    const bytes=await model(pack,download);
    if(!bytes) return postMessage({id,missing:true});
    await session?.release();
    session=null;
    session=await ort.InferenceSession.create(bytes,{executionProviders:["wasm"]});
    loaded=pack;
  }
  let ids=[];
  dictionary ??= await (await fetch(base+"piper_phonemize.data")).arrayBuffer();
  const phonemizer=await createPiperPhonemize({
    getPreloadedPackage:()=>dictionary.slice(0),
    locateFile:file=>base+file,
    print:line=>ids.push(...JSON.parse(line).phoneme_ids)
  });
  phonemizer.callMain(["-l",packs[pack][3],"--input",JSON.stringify([{text}]),"--espeak_data","/espeak-ng-data"]);
  if(!ids.length) throw Error("No pronounceable text.");
  const result=await session.run({
    input:new ort.Tensor("int64",BigInt64Array.from(ids,BigInt),[1,ids.length]),
    input_lengths:new ort.Tensor("int64",BigInt64Array.of(BigInt(ids.length))),
    scales:new ort.Tensor("float32",Float32Array.of(.333,1,packs[pack][4])),
    sid:new ort.Tensor("int64",BigInt64Array.of(BigInt(speaker)))
  });
  const audio=wav(result.output.data);
  postMessage({id,audio},[audio]);
}
onmessage=({data})=>{
  if(data?.cancel){
    cancelledUpTo=Math.max(cancelledUpTo,Number(data.upTo)||0);
    return;
  }
  queue=queue.then(()=>run(data)).catch(error=>postMessage({id:data.id,error:String(error),downloadFailed:Boolean(error?.downloadFailed)}));
};
