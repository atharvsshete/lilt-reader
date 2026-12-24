const {Builder}=require("selenium-webdriver");
const firefox=require("selenium-webdriver/firefox");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
(async()=>{
  const options=new firefox.Options().addArguments("-headless").setBinary("/usr/bin/firefox");
  const service=new firefox.ServiceBuilder(process.env.GECKODRIVER);
  const driver=await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(service).build();
  try {
    await driver.get(pathToFileURL("site/index.html").href);
    for(const width of [1280,460]){
      await driver.manage().window().setRect({width,height:850});
      assert(await driver.executeScript(`
        const one=q=>document.querySelector(q);
        return document.documentElement.scrollWidth<=innerWidth &&
          document.querySelectorAll('h1').length===1 && one('img').naturalWidth>0 &&
          [...document.links].every(a=>!a.hash || one(a.hash)) &&
          one('meta[name=description]').content && one('meta[property="og:title"]').content &&
          JSON.parse(one('script').textContent).softwareVersion==="2.0.0";
      `));
      console.log("Landing page passed at",width);
    }
  } finally {await driver.quit()}
})().catch(error=>{console.error(error);process.exitCode=1});
