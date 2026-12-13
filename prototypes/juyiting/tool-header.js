// Offline prototype: mirrors the host header without mounting the tool again.
function mountToolHeader(root, {title, description, price, draft = false}) {
  const nav = document.createElement('nav'); nav.className = 'tool-nav'; nav.setAttribute('aria-label','工具页导航');
  nav.innerHTML = '<a class="tool-back"></a><div class="tool-identity"><button type="button" class="tool-name" aria-expanded="false" aria-controls="tool-intro"></button></div><a href="index.html#home">进入工作台 →</a>';
  const back = nav.firstElementChild; back.textContent = draft ? '返回兵工坊' : '返回工具首页'; back.href = draft ? 'armory.html' : 'index.html#tool-home';
  if (!draft) for (const a of nav.querySelectorAll('a')) a.onclick = event => {event.preventDefault();location.hash = a.hash;location.reload()};
  const button = nav.querySelector('button'); button.textContent = title;
  if (price != null) {const meta = document.createElement('span'); meta.className = 'tool-meta'; meta.textContent = `每次 ${price} 文`; button.after(meta)}
  const intro = document.createElement('p'); intro.id='tool-intro';intro.className='tool-intro';intro.textContent=description;intro.hidden=true;
  button.onclick=()=>{intro.hidden=!intro.hidden;button.setAttribute('aria-expanded',String(!intro.hidden))};root.prepend(nav,intro);
  if (!draft && price > 0 && !location.search.includes('signed=1') && !location.hash.includes('progress')) {
    const hint=document.createElement('div');hint.textContent='登录领 20 文 · 限领一次';hint.style.cssText='font:13px/24px system-ui;text-align:center;color:#895022;background:#fcf6eb;border-radius:8px;margin:0 4px 6px';nav.after(hint)
  }
}
