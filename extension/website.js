(()=>{
  if(globalThis.liltWebsite) return;
  globalThis.liltWebsite=true;
  const segmenter=new Intl.Segmenter("en",{granularity:"sentence"});
  const blocks="p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td,th,figcaption,div,section,article,main,body,dt,dd,br";
  const ignore="script,style,noscript,template,textarea,input,select,button,svg,[hidden],[aria-hidden=true],[contenteditable]:not([contenteditable=false])";
  const chrome="nav,aside,footer,form";
  function collect(selection,target,caret){
    const targetEl=target?.nodeType===3?target.parentElement:target;
    const allowChrome=Boolean(selection || targetEl?.closest?.(chrome));
    const root=selection || target ? document.body :
      document.querySelector("article,main,[role=main]") || document.body;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    const parts=[];
    let block, text="", spans=[];
    function flush(){
      if(!text.trim()){text="";spans=[];return;}
      const nodes=spans;
      function range(start,end){
        const a=nodes.find(s=>s.end>start), b=nodes.find(s=>s.end>=end);
        const r=new Range();
        r.setStart(a.node,start-a.base);
        r.setEnd(b.node,end-b.base);
        return r;
      }
      for(const {segment,index} of segmenter.segment(text)){
        let offset=0;
        while(offset<segment.length){
          let chunk=segment.slice(offset,offset+320);
          if(offset+320<segment.length){
            const space=chunk.search(/\s+\S*$/);
            if(space>0) chunk=chunk.slice(0,space);
            else if(/[\uD800-\uDBFF]$/.test(chunk)) chunk=chunk.slice(0,-1);
          }
          const start=index+offset+chunk.length-chunk.trimStart().length;
          offset+=chunk.length;
          const value=chunk.trim();
          if(value) parts.push({text:value,range:(a=0,b=value.length)=>range(start+a,start+b)});
        }
      }
      text=""; spans=[];
    }
    for(let node; (node=walker.nextNode());){
      if(node.nodeType===Node.ELEMENT_NODE){
        if(node.tagName==="BR") flush();
        continue;
      }
      const el=node.parentElement;
      if(!el || el.closest(ignore) || (!allowChrome && el.closest(chrome)) ||
         (selection && !selection.intersectsNode(node))) continue;
      if(target && !target.contains(node) && !(target.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if(!el.checkVisibility({visibilityProperty:true,opacityProperty:true})) continue;
      const parent=el.closest(blocks);
      if(block!==parent){flush();block=parent;}
      const from=selection?.startContainer===node?selection.startOffset:caret?.offsetNode===node?caret.offset:0;
      const to=selection?.endContainer===node?selection.endOffset:node.length;
      if(to<=from) continue;
      const base=text.length-from;
      text+=node.data.slice(from,to);
      spans.push({node,base,end:text.length});
    }
    flush();
    return parts;
  }

  let session;
  browser.runtime.onMessage.addListener(({action,target})=>{
    if(!["listen","selection","here"].includes(action)) return;
    const sel=getSelection();
    const selection=action!=="here" && sel?.toString().trim()?sel.getRangeAt(0).cloneRange():null;
    if(session && action==="listen" && !selection){
      session.close();
      return Promise.resolve(true);
    }
    session?.close();
    let start=null;
    if(action==="here" && target!=null) start=browser.menus.getTargetElement(target);
    if(start?.matches("img")) start=start.closest(blocks);
    let parts=collect(selection,start), index=0;
    if(!parts.length && !selection && !start) parts=collect(null,document.body);
    if(selection && parts.length) sel.removeAllRanges();
    const host=document.createElement("div");
    host.id="lilt-dock";
    host.style.cssText="all:initial!important;position:fixed!important;bottom:10px!important;left:50%!important;transform:translateX(-50%)!important;width:min(680px,98vw)!important;height:130px!important;z-index:2147483647!important;display:block!important";
    const shadow=host.attachShadow({mode:"closed"});
    const iframe=document.createElement("iframe");
    iframe.title="Lilt reading controls";
    iframe.style.cssText="border:0;width:100%;height:100%;display:block";
    const port=browser.runtime.connect({name:"website"});
    const send=data=>port.postMessage(data);
    let picking=false;
    function clear(){
      CSS.highlights.delete("lilt-word");
      CSS.highlights.delete("lilt-sentence");
    }
    function close(){
      if(session?.close!==close) return;
      session=null;
      removeEventListener("click",pick,true);
      removeEventListener("pagehide",close);
      observer.disconnect();
      host.remove();
      clear();
      port.disconnect();
    }
    const initialBody=document.body;
    const observer=new MutationObserver(()=>{if(!host.isConnected || document.body!==initialBody) close()});
    session={close};
    addEventListener("pagehide",close);
    port.onDisconnect.addListener(close);
    function mark(name,r){
      const highlight=new Highlight(r);
      highlight.priority=Number(name==="word");
      CSS.highlights.set("lilt-"+name,highlight);
      const rect=r.getClientRects()[0];
      if(rect && (rect.top<50 || rect.bottom>host.getBoundingClientRect().top-12)){
        r.startContainer.parentElement.scrollIntoView({block:"center",behavior:"instant"});
        const top=r.getClientRects()[0]?.top;
        if(top<50 || top>host.getBoundingClientRect().top-12) scrollBy(0,top-innerHeight*.4);
      }
    }
    function show(i){
      picking=false;
      removeEventListener("click",pick,true);
      clear();
      index=Math.max(0,Math.min(parts.length-1,i));
      if(parts[index]){
        try {mark("sentence",parts[index].range())}
        catch {close();return}
      }
      send({index,count:parts.length,text:parts[index]?.text,next:parts[index+1]?.text});
    }
    function pick(e){
      if(!e.isTrusted || !picking || e.target===host) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      removeEventListener("click",pick,true);
      picking=false;
      const caret=document.caretPositionFromPoint(e.clientX,e.clientY);
      parts=collect(null,caret?.offsetNode?.nodeType===3?caret.offsetNode:e.target,caret);
      show(0);
    }
    port.onMessage.addListener(msg=>{
      if(msg.id){
        iframe.src=browser.runtime.getURL("dock.html#"+msg.id);
        shadow.append(iframe);
        document.documentElement.append(host);
        observer.observe(document.documentElement,{childList:true});
      } else if(msg.ready) show(0);
      else if(msg.close) close();
      else if(msg.height) host.style.setProperty("height",msg.height+"px","important");
      else if(msg.pick){
        picking=true;
        addEventListener("click",pick,true);
      } else if(msg.seek!=null) show(msg.seek);
      else if(msg.word && msg.index===index){
        try {mark("word",parts[index].range(...msg.word))}
        catch {close()} // The site replaced the original text.
      }
    });
    return Promise.resolve(true);
  });
})();
