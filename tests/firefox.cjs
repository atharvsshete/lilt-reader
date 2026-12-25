const {Builder,By,Key}=require("selenium-webdriver");
const firefox=require("selenium-webdriver/firefox");
const path=require("node:path"), fs=require("node:fs"), http=require("node:http"), assert=require("node:assert/strict");
const server=http.createServer((req,res)=>{
  if(req.url==="/test.pdf"){res.setHeader("Content-Type","application/pdf");return res.end(fs.readFileSync(".test/test.pdf"))}
  res.setHeader("Content-Type","text/html");
  res.end(fs.readFileSync("tests/article.html"));
});
(async()=>{
  server.listen(0,"127.0.0.1");
  const options=new firefox.Options().addArguments("-headless").setBinary("/usr/bin/firefox");
  const service=new firefox.ServiceBuilder(process.env.GECKODRIVER).addArguments("--allow-system-access");
  const driver=await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(service).build();
  const el=id=>driver.findElement(By.id(id));
  const js=(s,...args)=>driver.executeScript(s,...args);
  const wait=(s,ms=60000)=>driver.wait(()=>js("return Boolean("+s+")"),ms,s,250);
  const shot=async name=>{
    fs.mkdirSync("review",{recursive:true});
    const overflow=await js("return [document.documentElement.scrollWidth, innerWidth]");
    assert(overflow[0]<=overflow[1],`Horizontal overflow on ${name}: ${overflow[0]} > ${overflow[1]}`);
    fs.writeFileSync("review/"+name+".png",await driver.takeScreenshot(),"base64");
  };
  try{
    await driver.installAddon(path.resolve("dist/lilt-reader.zip"),true);
    const base="http://127.0.0.1:"+server.address().port;
    await driver.get(base);
    const before=await driver.getAllWindowHandles();
    await driver.setContext("chrome");
    await js('gBrowser.selectedTab=gBrowser.tabs.find(t=>t.linkedBrowser.currentURI.spec.startsWith("http://127.0.0.1:"))');
    await driver.setContext("content");
    await js('const n=document.querySelector("p").firstChild;getSelection().setBaseAndExtent(n,12,n,n.length)');

    // 1. Focused reader (Alt+Shift+R)
    await driver.setContext("chrome");
    await wait(`document.querySelector('keyset[id*=lilt] key[key="R"]')`);
    await js(`document.querySelector('keyset[id*=lilt] key[key="R"]').doCommand()`);
    await driver.setContext("content");
    await driver.wait(async()=>(await driver.getAllWindowHandles()).length>before.length,15000);
    await driver.switchTo().window((await driver.getAllWindowHandles()).find(id=>!before.includes(id)));
    await wait('document.querySelector(".active")');
    console.log(await el("body").getText());
    assert.match(await driver.findElement(By.css(".active")).getText(),/^The winter/);
    assert.doesNotMatch(await el("body").getText(),/Ignore this/);
    await wait('!document.getElementById("download").hidden'); await el("download").click();
    await wait('document.querySelector("#status").textContent.includes("Reading")',150000);
    await wait('CSS.highlights.get("lilt-word")?.size && document.querySelector("audio").currentTime>0.15');
    console.log("Article playing",await el("status").getText());
    await el("play").click();
    assert.match(await el("status").getText(),/Paused/);
    const timing=()=>js('return [document.querySelector("audio").currentTime,[...CSS.highlights.get("lilt-word")][0].startOffset]');
    const paused=await timing();
    await shot("reader");
    const selectedTheme=()=>js('return document.querySelector("#themes input:checked").value');
    const background=()=>js('return getComputedStyle(document.documentElement).backgroundColor');
    const setTheme=async theme=>{
      await driver.findElement(By.css('#themes input[value="'+theme+'"]')).click();
      assert.equal(await selectedTheme(),theme);
    };
    assert.equal(await selectedTheme(),"system");
    await el("appearance").click();
    const colors=new Set();
    for(const theme of ["white","paper","sepia","sage","dusk","midnight"]){
      await setTheme(theme);
      colors.add(await background());
    }
    assert.equal(colors.size,6);
    await el("appearance").click();
    await shot("dark");
    await el("appearance").click();
    await setTheme("sage");
    const sage=await background();
    await shot("themes");
    await el("appearance").click();
    console.log("All six backgrounds and System selectable with playback position intact");
    await el("browse").click();
    assert.equal(await js('return new Set([...document.querySelectorAll(".pick")].map(b=>b.firstChild.textContent)).size'),16);
    await driver.findElement(By.css("#list .row button:last-child")).click();
    await shot("voices");
    await el("saved").click();
    assert.equal(await js('return document.querySelectorAll(".pick").length'),1);
    await el("saved").click();
    await el("search").sendKeys("8");
    assert.match(await driver.findElement(By.css(".pick")).getText(),/8/);
    await driver.findElement(By.css("#list button")).click();
    await wait('document.getElementById("sample").currentTime>0.1');
    await el("close").click();
    await driver.sleep(400);
    console.log("16 unique aliases, favorite, search and preview");
    assert.deepEqual(await timing(),paused);
    await js('speed.value="1.5"; speed.dispatchEvent(new Event("change"))');
    await el("play").click();
    assert.equal(await js('return document.querySelector("audio").playbackRate'),1.5);
    await driver.wait(async()=> (await timing())[1]>paused[1],4000);
    console.log("Word advanced at 1.5x after pause");
    await wait('document.querySelector(".active").textContent.includes("decided")');
    console.log("Sentence advanced");
    await el("prev").click();
    await js('voice.value="5"; voice.dispatchEvent(new Event("change"))');
    await wait('document.querySelector("#status").textContent.includes("Reading")');

    // 2. Original Visual PDF.js mode + Edge PDF Editor tools
    await driver.manage().window().setRect({width:1280,height:900});
    await el("file").sendKeys(path.resolve(".test/test.pdf"));
    await wait('document.documentElement.dataset.view==="pdf" && document.querySelector(".pdf-page[data-page=\\"1\\"][data-rendered=\\"true\\"] canvas") && document.querySelector("#status").textContent.includes("Reading")');
    await wait('document.querySelector(".pdf-mark-sentence") && document.querySelector(".pdf-mark-word")');
    console.log("Original visual PDF playing with in-place canvas and highlights");

    // Selection in visual PDF textLayer -> Read from selection
    await el("play").click();
    await js(`
      const spans=[...document.querySelectorAll('.pdf-page[data-page="1"] .textLayer span[data-item-index]')];
      const s=spans.find(el=>el.textContent.includes("document")) || spans[0];
      const n=s.firstChild;
      const idx=Math.max(0,n.textContent.indexOf("document"));
      getSelection().setBaseAndExtent(n,idx,n,Math.min(n.length,idx+8));
      document.dispatchEvent(new Event("selectionchange"));
    `);
    await wait('!document.getElementById("from").hidden');
    await el("from").click();
    await wait('document.querySelector("#status").textContent.includes("Reading")');
    console.log("Visual PDF Read from selection passed");

    // Next/Prev across pages 1 -> 2 -> 1 -> 2
    await el("next").click();
    await el("next").click();
    await wait('document.getElementById("pdf-page-input").value==="2" && document.querySelector("#status").textContent.includes("Reading")');
    await el("prev").click();
    await wait('document.getElementById("pdf-page-input").value==="1"');
    await el("next").click();
    await wait('document.getElementById("pdf-page-input").value==="2"');
    console.log("Visual PDF multi-page navigation passed");

    // Toggle Focused text view and back to Original pages
    await el("play").click(); // pause before toggling view so sentence doesn't advance past end
    await el("view-mode").click();
    await wait('document.documentElement.dataset.view==="article" && /second page|reached the end/.test(document.querySelector("#body .active")?.textContent||"")');
    await el("view-mode").click();
    await wait('document.documentElement.dataset.view==="pdf"');
    await el("prev").click();
    await el("prev").click();
    await wait('document.getElementById("pdf-page-input").value==="1"');
    console.log("PDF view-mode toggle passed");

    // Edge PDF Editor tools: Sidebar (Thumbnails + TOC)
    await el("pdf-sidebar-toggle").click();
    await wait('document.querySelectorAll(".pdf-thumb").length===2');
    await driver.findElement(By.css('.pdf-sidebar-tabs button[data-tab="outline"]')).click();
    await wait('document.querySelector(".pdf-outline").textContent.includes("No table of contents")');
    await driver.findElement(By.css('.pdf-sidebar-tabs button[data-tab="thumbnails"]')).click();
    console.log("PDF sidebar thumbnails and TOC verified");

    // Highlight tool (drag region on page 1)
    await driver.findElement(By.css('button[data-tool="highlight"]')).click();
    await js(`
      const layer=document.querySelector('.pdf-page[data-page="1"] .pdf-annotations');
      const r=layer.getBoundingClientRect();
      const fire=(type,x,y)=>layer.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:r.left+x,clientY:r.top+y,pointerId:1,button:0,buttons:type==="pointerup"?0:1}));
      fire("pointerdown",60,90); fire("pointermove",260,120); fire("pointerup",260,120);
    `);
    await wait('document.querySelectorAll(".pdf-user-highlight").length>=1');

    // Draw tool (freehand ink stroke on page 1)
    await driver.findElement(By.css('button[data-tool="draw"]')).click();
    await js(`
      const layer=document.querySelector('.pdf-page[data-page="1"] .pdf-annotations');
      const r=layer.getBoundingClientRect();
      const fire=(type,x,y)=>layer.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:r.left+x,clientY:r.top+y,pointerId:2,button:0,buttons:type==="pointerup"?0:1}));
      fire("pointerdown",80,220); fire("pointermove",150,250); fire("pointermove",240,210); fire("pointerup",240,210);
    `);
    await wait('document.querySelectorAll(".pdf-ink-svg path").length>=1');

    // Add Text tool
    await driver.findElement(By.css('button[data-tool="text"]')).click();
    await js(`
      const layer=document.querySelector('.pdf-page[data-page="1"] .pdf-annotations');
      const r=layer.getBoundingClientRect();
      layer.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,clientX:r.left+90,clientY:r.top+155,pointerId:3,button:0,buttons:1}));
      layer.dispatchEvent(new PointerEvent("pointerup",{bubbles:true,clientX:r.left+90,clientY:r.top+155,pointerId:3,button:0,buttons:0}));
    `);
    await wait('document.querySelector(".pdf-textbox textarea")');
    await js(`
      const ta=document.querySelector(".pdf-textbox textarea");
      ta.focus();
      ta.value="Café — Αθήνα";
      ta.dispatchEvent(new Event("input",{bubbles:true}));
      ta.blur();
    `);

    // Comment / Sticky note tool
    await driver.findElement(By.css('button[data-tool="comment"]')).click();
    await js(`
      const layer=document.querySelector('.pdf-page[data-page="1"] .pdf-annotations');
      const r=layer.getBoundingClientRect();
      layer.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,clientX:r.left+300,clientY:r.top+160,pointerId:4,button:0,buttons:1}));
      layer.dispatchEvent(new PointerEvent("pointerup",{bubbles:true,clientX:r.left+300,clientY:r.top+160,pointerId:4,button:0,buttons:0}));
    `);
    await wait('document.querySelector(".pdf-comment-popover textarea")');
    await js(`
      const ta=document.querySelector(".pdf-comment-popover textarea");
      ta.focus();
      ta.value="Check citation (नमस्ते)";
      ta.dispatchEvent(new Event("input",{bubbles:true}));
      ta.blur();
    `);

    // Undo / Redo
    const commentsBefore=await js('return document.querySelectorAll(".pdf-comment-pin").length');
    assert.equal(commentsBefore,1);
    await el("pdf-undo").click();
    await wait('document.querySelectorAll(".pdf-comment-pin").length===0');
    await el("pdf-redo").click();
    await wait('document.querySelectorAll(".pdf-comment-pin").length===1');
    console.log("PDF highlight, draw, text, comment, undo/redo passed");

    // Erase highlight then Undo to restore
    await driver.findElement(By.css('button[data-tool="erase"]')).click();
    await js(`
      const pageEl=document.querySelector('.pdf-page[data-page="1"]');
      const hl=document.querySelector(".pdf-user-highlight");
      const r=hl.getBoundingClientRect();
      const cx=r.left+r.width/2, cy=r.top+r.height/2;
      pageEl.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,clientX:cx,clientY:cy,pointerId:5,button:0,buttons:1}));
      pageEl.dispatchEvent(new PointerEvent("pointerup",{bubbles:true,clientX:cx,clientY:cy,pointerId:5,button:0,buttons:0}));
    `);
    await wait('document.querySelectorAll(".pdf-user-highlight").length===0');
    await el("pdf-undo").click();
    await wait('document.querySelectorAll(".pdf-user-highlight").length===1');
    console.log("PDF erase and undo passed");

    // Switch back to Select & capture screenshot of annotated PDF + sidebar
    await driver.findElement(By.css('button[data-tool="select"]')).click();
    await shot("pdf-editor");

    // Rotate 90°, Spread toggle, Page jump
    await el("pdf-rotate").click();
    await wait('document.querySelector(".pdf-page[data-page=\\"1\\"][data-rendered=\\"true\\"]")');
    await el("pdf-spread").click();
    assert.equal(await js('return document.getElementById("pdf-pages").dataset.layout'),"spread");
    await el("pdf-spread").click();
    await js('const inp=document.getElementById("pdf-page-input"); inp.value="2"; inp.dispatchEvent(new Event("change"));');
    await driver.sleep(200);

    // Export annotated PDF via pdf-lib inside Firefox and verify valid PDF bytes
    await driver.manage().setTimeouts({script:150000});
    const dirty=()=>js('return !window.dispatchEvent(new Event("beforeunload",{cancelable:true}))');
    assert(await dirty(),"unsaved changes must warn");
    const exported=await driver.executeAsyncScript(`
      const done=arguments[0];
      document.addEventListener("click",function intercept(e){
        if(!e.target.matches("a[download]")) return;
        document.removeEventListener("click",intercept,true);
        e.preventDefault();
        fetch(e.target.href).then(r=>r.arrayBuffer()).then(buf=>{
        const bytes=new Uint8Array(buf);
        let bin="";
        for(let i=0;i<bytes.length;i++) bin+=String.fromCharCode(bytes[i]);
        done({len:bytes.length,header:bin.slice(0,5),b64:btoa(bin)});
        }).catch(e=>done({error:String(e)}));
      },true);
      document.getElementById("pdf-save").click();
    `);
    assert(!exported.error,`Export error: ${exported.error}`);
    assert.equal(exported.header,"%PDF-");
    assert(exported.len>3500,`Exported PDF too small: ${exported.len}`);
    fs.writeFileSync(".test/exported-annotated.pdf",Buffer.from(exported.b64,"base64"));
    const {PDFDocument}=require("pdf-lib");
    const savedDoc=await PDFDocument.load(fs.readFileSync(".test/exported-annotated.pdf"));
    assert.equal(savedDoc.getPageCount(),2);
    assert.equal(await dirty(),false);
    const {PDFName}=require("pdf-lib");
    const notes=savedDoc.getPage(0).node.Annots().asArray();
    assert(notes.some(ref=>savedDoc.context.lookup(ref).get(PDFName.of("Contents"))?.decodeText()==="Check citation (नमस्ते)"));
    console.log("Unsaved edit guard, Unicode annotation and Save verified");
    assert.equal(savedDoc.getPage(0).getRotation().angle,90);
    console.log("Edge PDF editor tools + offline pdf-lib export verified:",exported.len,"bytes");

    // Close sidebar for mobile/OCR tests
    await el("pdf-sidebar-toggle").click();

    // 3. Scanned & Blank PDF OCR detection
    await el("file").sendKeys(path.resolve(".test/scan.pdf"));
    await wait('document.querySelector("#status").textContent.includes("OCR")');
    await driver.manage().window().setRect({width:460,height:850});
    await shot("pdf");
    await el("file").sendKeys(path.resolve(".test/blank.pdf"));
    await wait('document.querySelector("#status").textContent.includes("OCR")');
    console.log("Blank PDF detected");

    // 4. HTTP PDF with optional host permission
    await el("url").sendKeys(base+"/test.pdf");
    await driver.findElement(By.css("form button")).click();

    await driver.setContext("chrome");
    await wait('document.querySelector("#addon-webext-permissions-notification")?.button');
    await driver.sleep(1200);
    await js('document.querySelector("#addon-webext-permissions-notification").button.click()');
    await driver.setContext("content");
    await wait('document.documentElement.dataset.view==="pdf" && document.querySelector("#status").textContent.includes("Reading")');
    console.log("HTTP PDF playing");
    await el("play").click(); // pause before taking mobile screenshots so playback doesn't finish page 2 early
    assert.equal(await background(),sage);
    await shot("mobile");
    await el("appearance").click();
    await setTheme("sepia");
    const sepia=await background();
    await shot("mobile-themes");
    await el("appearance").click();
    while(await js('return document.getElementById("pdf-page-input").value!=="2"') && !(await js('return document.getElementById("next").disabled'))){
      await el("next").click();
      await driver.sleep(150);
    }
    await el("play").click();
    await wait('document.getElementById("pdf-page-input").value==="2" && document.querySelector("#status").textContent.includes("Reading")');
    console.log("HTTP page two playing");
    await el("play").click();

    // 5. Offline mode: reload theme persistence + offline PDF + live website in-page playback!
    await driver.setContext("chrome");
    await js("Services.io.offline=true");
    await driver.setContext("content");
    const measure=async(pack,download)=>driver.executeAsyncScript(`
      const [pack,download,done]=arguments;
      const worker=new Worker("speech.js");
      worker.onerror=e=>done(e.message);
      worker.onmessage=({data})=>{
        worker.terminate();
        if(!data.audio) return done(data);
        const samples=new Int16Array(data.audio,44);
        const rms=Math.sqrt(samples.reduce((sum,x)=>sum+x*x,0)/samples.length);
        done({rms,seconds:samples.length/22050,online:navigator.onLine});
      };
      worker.postMessage({id:1,speaker:0,pack,download,text:"This is a new sentence for the voice test."});
    `,pack,download);
    await driver.navigate().refresh();
    assert.equal(await selectedTheme(),"sepia");
    assert.equal(await background(),sepia);
    console.log("PDF uses article background and saves changes across reloads");
    await el("file").sendKeys(path.resolve(".test/test.pdf"));
    await wait('document.querySelector("audio")?.currentTime>0.1');
    await el("play").click();
    console.log("Offline PDF replay after reader reload");

    // Live website in-page playback (Alt+Shift+L) while OFFLINE
    const readerHandle=await driver.getWindowHandle();
    await driver.switchTo().window(before[0]);
    await driver.manage().window().setRect({width:1200,height:900});
    const handlesBeforeLive=(await driver.getAllWindowHandles()).length;
    const action=async()=>{
      await driver.setContext("chrome");
      await js(`document.querySelector('keyset[id*=lilt] key[key="L"]').doCommand()`);
      await driver.setContext("content");
    };
    await js('getSelection().removeAllRanges(); window.originalNode=document.querySelector("em")');
    await action();
    await wait('document.getElementById("lilt-dock")');
    assert.equal((await driver.getAllWindowHandles()).length,handlesBeforeLive,"In-page playback must not open a new tab");
    await wait('CSS.highlights.get("lilt-sentence")?.size && CSS.highlights.get("lilt-word")?.size');
    await shot("website");
    assert(await js('return originalNode===document.querySelector("em") && !navigator.onLine'));
    await action();
    await wait('!document.getElementById("lilt-dock") && !CSS.highlights.has("lilt-word") && !CSS.highlights.has("lilt-sentence")');
    console.log("Offline live DOM playback, shared voice cache, and cleanup passed");

    // 6. Fresh offline US worker, UK download, corrupt cache integrity rejection
    await driver.switchTo().window(readerHandle);
    const us=await measure(0,false);
    console.log("Fresh offline US worker",us);
    assert(us.online===false && us.rms>100 && us.seconds>1);
    await driver.setContext("chrome");
    await js("Services.io.offline=false");
    await driver.setContext("content");
    const uk=await measure(1,true);
    console.log("UK pack",uk);
    assert(uk.rms>100 && uk.seconds>1);
    await driver.executeAsyncScript(`
      const done=arguments[0];
      caches.open("voices-v2").then(async cache=>{
        const key=(await cache.keys()).find(r=>r.url.includes("libritts_r"));
        await cache.put(key,new Response("bad data"));
        done(true);
      });
    `);
    assert.match((await measure(0,false)).error,/integrity check failed/);
    console.log("Corrupt cache rejected");
  }catch(e){ console.error(await driver.getCurrentUrl(),await js("return document.body.innerText.slice(0,500)"));throw e }
  finally{await driver.quit();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
