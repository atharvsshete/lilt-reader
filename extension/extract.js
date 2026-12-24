(() => {
  if (document.contentType === "application/pdf") return null;
  const selected = getSelection().toString().trim();
  const article = new Readability(document.cloneNode(true), {
    serializer: node => node
  }).parse();
  const root = article?.content || document.querySelector("article, main") || document.body;
  const selector = "p,h1,h2,h3,h4,li,blockquote,pre,td,figcaption";
  const blocks = [...root.querySelectorAll(selector)]
    .filter(el => !el.querySelector(selector) && !el.closest("nav,aside,footer,form,[hidden]"))
    .map(el => el.textContent.trim()).filter(Boolean);
  if (!blocks.length && root.textContent.trim()) blocks.push(root.innerText || root.textContent);
  return blocks.length || selected ? {title:article?.title || document.title, blocks, selected} : null;
})();
