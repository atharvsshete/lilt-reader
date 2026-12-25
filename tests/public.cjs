// Opt-in network test. Only visit these public fixtures in a disposable profile.
const {Builder,By}=require("selenium-webdriver");
const firefox=require("selenium-webdriver/firefox");
const path=require("node:path"),fs=require("node:fs"),assert=require("node:assert/strict");
(async()=>{
  const driver=await new Builder().forBrowser("firefox")
    .setFirefoxOptions(new firefox.Options().addArguments("-headless").setPageLoadStrategy("eager").setBinary("/usr/bin/firefox"))
    .setFirefoxService(new firefox.ServiceBuilder(process.env.GECKODRIVER).addArguments("--allow-system-access")).build();
  const js=s=>driver.executeScript(s);
  const wait=(s,ms=30000)=>driver.wait(()=>js("return Boolean("+s+")"),ms,s,250);
  const el=id=>driver.findElement(By.id(id));
  const shot=async id=>fs.writeFileSync(".test/"+id+".png",await driver.takeScreenshot(),"base64");
  async function chrome(fn){
    await driver.setContext("chrome");
    try {await fn()} finally {await driver.setContext("content")}
  }
  const invoke=()=>chrome(async()=>{
    await wait(`document.querySelector('keyset[id*=lilt] key[key="L"]')`);
    await js(`document.querySelector('keyset[id*=lilt] key[key="L"]').doCommand()`);
  });
  try{
    await driver.installAddon(path.resolve("dist/lilt-reader.zip"),true);
    for(const [name,url] of Object.entries({paper:"https://arxiv.org/pdf/1706.03762",form:"https://www.irs.gov/pub/irs-pdf/fw4.pdf",moon:"https://en.wikipedia.org/wiki/Moon",earth:"https://science.nasa.gov/earth/facts/"})){
      console.log("Opening",url);
      try{
        await driver.get(url);
        const handle=await driver.getWindowHandle();
        if(name==="paper"||name==="form"){
          await wait('document.contentType==="application/pdf"||document.querySelector("#viewerContainer")');
          await invoke();
          await wait('location.protocol==="moz-extension:" && document.getElementById("url")?.value');
          assert.equal(await driver.getWindowHandle(),handle);
          assert.equal(new URL(await el("url").getAttribute("value")).hostname,new URL(url).hostname);
          await el("load-link").click();
          await chrome(async()=>{
            await wait('document.querySelector("#addon-webext-permissions-notification")?.button');
            await driver.sleep(1250);
            await js('document.querySelector("#addon-webext-permissions-notification").button.click()');
          });
          await wait('document.querySelector(".pdf-page canvas")');
          console.log(name,"pages",await js('return document.querySelectorAll(".pdf-page").length'));
          await wait('!document.getElementById("download").hidden || document.querySelector("audio").currentTime>0');
          if(await el("download").isDisplayed()) await el("download").click();
          await wait('document.querySelector(".pdf-mark-word") && document.querySelector("audio").currentTime>0.12',150000);
          await shot(name);
          await el("play").click();
          await js('const p=document.getElementById("pdf-page-input");p.value="2";p.dispatchEvent(new Event("change"))');
          await wait(`document.querySelector('.pdf-page[data-page="2"] canvas')`);
          console.log(name,"speech, word highlight and page two passed");
        } else {
          await wait('Array.from(document.querySelectorAll("p")).some(p=>p.innerText.length>180)');
          await js('const p=Array.from(document.querySelectorAll("article p, main p, p")).find(p=>p.innerText.length>180 && p.getClientRects().length);window.testParagraph=p;getSelection().selectAllChildren(p)');
          await invoke();
          await wait('document.getElementById("lilt-dock") && CSS.highlights.get("lilt-word")?.size',45000);
          const word=()=>js('return [...CSS.highlights.get("lilt-word")][0].toString()');
          const first=await word();
          await driver.wait(async()=>await word()!==first,6000);
          assert(await js('return window.testParagraph.contains([...CSS.highlights.get("lilt-sentence")][0].startContainer)'));
          await shot(name);
          await invoke();
          await wait('!document.getElementById("lilt-dock")');
          console.log(name,"selection, moving word, original DOM and cleanup passed");
        }
      }catch(e){
        console.error(name,e.message,await driver.getCurrentUrl(),await js('return document.getElementById("status")?.textContent || document.title'));
        await shot(name+"-error");process.exitCode=1;
      }
    }
  }finally{await driver.quit()}
})().catch(e=>{console.error(e);process.exitCode=1});
