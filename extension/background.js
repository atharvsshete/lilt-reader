const sources = new Map();
browser.browserAction.onClicked.addListener(async tab => {
  if (!tab) [tab] = await browser.tabs.query({active:true,currentWindow:true});
  tab ||= {};
  let source = {url:tab.url || "", title:tab.title};
  if (!/\.pdf([?#]|$)/i.test(source.url)) {
    try {
      await browser.tabs.executeScript(tab.id,{file:"vendor/Readability.js"});
      const [article] = await browser.tabs.executeScript(tab.id,{file:"extract.js"});
      if (article) source = article;
    } catch {} // Protected pages and the built-in viewer require a file or link.
  }
  const token = crypto.randomUUID();
  sources.set(token,source);
  setTimeout(()=>sources.delete(token),60000);
  await browser.tabs.create({url:browser.runtime.getURL("reader.html#"+token)});
});
browser.runtime.onMessage.addListener((token,sender)=>{
  if (!sender.url?.startsWith(browser.runtime.getURL("reader.html#"))) return;
  const source = sources.get(token);
  sources.delete(token);
  return Promise.resolve(source);
});
