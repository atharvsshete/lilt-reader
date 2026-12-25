const {Builder,By}=require("selenium-webdriver");
const firefox=require("selenium-webdriver/firefox");
const {PDFDocument,StandardFonts}=require("pdf-lib");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
(async()=>{
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);
  for(let i=1;i<=120;i++) pdf.addPage([612,792]).drawText("Chapter "+i+". The lake was still.",{x:60,y:710,font,size:16});
  fs.writeFileSync(".test/large.pdf",await pdf.save());
  const driver=await new Builder().forBrowser("firefox")
    .setFirefoxOptions(new firefox.Options().addArguments("-headless").setBinary("/usr/bin/firefox"))
    .setFirefoxService(new firefox.ServiceBuilder(process.env.GECKODRIVER).addArguments("--allow-system-access")).build();
  const js=s=>driver.executeScript(s);
  const wait=s=>driver.wait(()=>js("return Boolean("+s+")"),30000,s,250);
  const open=f=>driver.findElement(By.id("file")).sendKeys(path.resolve(".test/"+f));
  try{
    await driver.installAddon(path.resolve("dist/lilt-reader.zip"),true);
    await driver.get("about:blank");
    await driver.setContext("chrome");
    await wait(`document.querySelector('keyset[id*=lilt] key[key="R"]')`);
    await js(`document.querySelector('keyset[id*=lilt] key[key="R"]').doCommand()`);
    await driver.setContext("content");
    await driver.wait(async()=>(await driver.getAllWindowHandles()).length>1,10000);
    await driver.switchTo().window((await driver.getAllWindowHandles()).at(-1));
    await wait('document.getElementById("file")');
    await open("large.pdf");
    await wait('document.querySelectorAll(".pdf-page").length===120');
    await js('const p=document.getElementById("pdf-page-input");p.value="120";p.dispatchEvent(new Event("change"))');
    await wait(`document.querySelector('.pdf-page[data-page="120"] canvas')`);
    const count=await js('return document.querySelectorAll(".pdf-page canvas").length');
    console.log("Reached page 120 with",count,"canvas elements");
    assert(count<=8);
    await open("test.pdf");
    await wait('document.querySelectorAll(".pdf-page").length===2 && document.querySelectorAll(".pdf-page canvas").length===2');
    await js('window.print=()=>{window.requested=true};document.getElementById("pdf-print").click()');
    await wait("window.requested");
    const bytes=Buffer.from(await driver.printPage({background:true}),"base64");
    fs.writeFileSync(".test/print.pdf",bytes);
    const pages=(await PDFDocument.load(bytes)).getPageCount();
    console.log("Firefox printed",pages,"pages");
    assert.equal(pages,2);
  }finally{await driver.quit()}
})().catch(e=>{console.error(e);process.exitCode=1});
