const sources = new Map();
async function reader(tab, pdf) {
  let source = {url:tab.url || "", title:tab.title, pdf};
  if (!pdf) {
    try {
      await browser.tabs.executeScript(tab.id,{file:"vendor/Readability.js"});
      const [article] = await browser.tabs.executeScript(tab.id,{file:"extract.js"});
      if (article) source = article;
    } catch {} // Protected pages require a file or link.
  }
  const token = crypto.randomUUID();
  sources.set(token,source);
  setTimeout(()=>sources.delete(token),60000);
  const url=browser.runtime.getURL("reader.html#"+token);
  if(pdf) await browser.tabs.update(tab.id,{url});
  else await browser.tabs.create({url});
}
browser.runtime.onMessage.addListener((token,sender)=>{
  if (!sender.url?.startsWith(browser.runtime.getURL("reader.html#"))) return;
  const source = sources.get(token);
  sources.delete(token);
  return Promise.resolve(source);
});

async function launch(tab, action="listen", target) {
  if (!tab) [tab] = await browser.tabs.query({active:true,currentWindow:true});
  if (!tab) return;
  const url = tab.url || "";
  let pdf = /\.pdf(?:[?#]|$)/i.test(url) || /\/pdf\//i.test(url);
  try {
    if(!pdf) [pdf]=await browser.tabs.executeScript(tab.id,{code:'document.contentType==="application/pdf"'});
    if(!pdf && action!=="focused"){
      await browser.tabs.executeScript(tab.id,{file:"website.js"});
      await browser.tabs.sendMessage(tab.id,{action,target},{frameId:0});
      return;
    }
  } catch {
    // Firefox blocks script injection on its built-in PDF viewer (even when the URL has no .pdf suffix)
    // and on file:// PDFs. Treat unscriptable http(s)/file tabs as PDF handoffs unless focused mode was asked.
    if (!pdf && action !== "focused" && /^(?:https?:|file:)/i.test(url) && !/^https:\/\/(?:addons|accounts)\.mozilla\.org\//i.test(url)) {
      pdf = true;
    }
  }
  return reader(tab,pdf);
}
browser.browserAction.onClicked.addListener(tab=>launch(tab));
browser.menus.create({id:"here",title:"Listen from here with Lilt",contexts:["page","link","image"]});
browser.menus.create({id:"selection",title:"Listen to selection with Lilt",contexts:["selection"]});
browser.menus.create({id:"focused",title:"Open focused reader",contexts:["page","selection","link","browser_action"]});
browser.menus.onClicked.addListener((info,tab)=>launch(tab,info.menuItemId,info.targetElementId));

// Pair a content script with its private iframe once. Never relay window messages.
const waiting=new Map();
browser.runtime.onConnect.addListener(port=>{
  if(port.name==="website" && port.sender.tab && port.sender.frameId===0){
    const id=crypto.randomUUID(), tab=port.sender.tab.id;
    const style={file:"website.css",cssOrigin:"user"};
    const inserted=browser.tabs.insertCSS(tab,style).catch(()=>{});
    const timer=setTimeout(()=>{cleanup();port.disconnect()},15000);
    function cleanup(){
      clearTimeout(timer);
      waiting.delete(id);
      inserted.then(()=>browser.tabs.removeCSS(tab,style)).catch(()=>{});
    }
    waiting.set(id,{port,timer,cleanup,tab});
    port.onDisconnect.addListener(cleanup);
    port.postMessage({id});
    return;
  }
  const entry=waiting.get(port.name);
  if(!entry || port.sender.url?.split("#")[0]!==browser.runtime.getURL("dock.html") ||
     (port.sender.tab && port.sender.tab.id!==entry.tab)){
    port.disconnect();
    return;
  }
  waiting.delete(port.name);
  clearTimeout(entry.timer);
  entry.port.onMessage.addListener(data=>port.postMessage(data));
  port.onMessage.addListener(data=>entry.port.postMessage(data));
  entry.port.onDisconnect.addListener(()=>port.disconnect());
  port.onDisconnect.addListener(()=>{
    entry.cleanup();
    entry.port.disconnect();
  });
  entry.port.postMessage({ready:true});
});

browser.commands.onCommand.addListener(command=>{
  if(command==="focused") return launch(null,"focused");
});
