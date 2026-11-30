// Minimal renderer for the design/screens/*.dc.html mockup format (the original support.js was not in the handoff).
// Used by scripts/design/export-static.ts to render mockups for the static roadmap screens and for visual comparison.
(function () {
  class DCLogic { constructor(props) { this.props = props || {}; this.state = {}; } setState(s) { Object.assign(this.state, s); rerender(); } }
  window.DCLogic = DCLogic;
  const cache = {};
  function load(name) {
    const file = name.endsWith('.html') ? name : name + '.dc.html';
    if (cache[file]) return cache[file];
    const x = new XMLHttpRequest(); x.open('GET', file, false); x.send();
    let src = x.responseText
      .replace(/<sc-(for|if)\b/g, '<template data-k="$1"').replace(/<\/sc-(for|if)>/g, '</template>')
      .replace(/<dc-import\b/g, '<template data-k="import"').replace(/<\/dc-import>/g, '</template>');
    const doc = new DOMParser().parseFromString(src, 'text/html');
    const xdc = doc.querySelector('x-dc');
    const helmet = xdc.querySelector('helmet');
    const script = doc.querySelector('script[data-dc-script]');
    let Comp = null;
    if (script) Comp = new Function('DCLogic', script.textContent + '\n;return Component;')(DCLogic);
    if (helmet) helmet.remove();
    cache[file] = { xdc, helmet, Comp };
    return cache[file];
  }
  const ev = (expr, scope) => { try { return new Function('s', 'with(s){return (' + expr + ')}')(scope); } catch (e) { return undefined; } };
  function interp(str, scope) {
    const m = str.match(/^\s*\{\{([\s\S]+?)\}\}\s*$/);
    if (m) return ev(m[1], scope);
    return str.replace(/\{\{([\s\S]+?)\}\}/g, (_, e) => { const v = ev(e, scope); return v == null ? '' : String(v); });
  }
  const headDone = new Set();
  function renderComponent(name, props, out) {
    const c = load(name);
    if (c.helmet && !headDone.has(name)) { headDone.add(name); for (const n of [...c.helmet.childNodes]) document.head.appendChild(document.importNode(n, true)); }
    // One instance per mockup file, kept across re-renders so setState survives (tabs, opened cards).
    const inst = c.Comp ? (c.inst || (c.inst = new c.Comp(props))) : null;
    if (inst) inst.props = props;
    const vals = inst ? inst.renderVals() : {};
    const scope = Object.assign({}, props, vals);
    for (const n of c.xdc.childNodes) renderNode(n, scope, out);
  }
  function renderNode(n, scope, out) {
    if (n.nodeType === 3) { out.appendChild(document.createTextNode(interp(n.textContent, scope))); return; }
    if (n.nodeType !== 1) return;
    if (n.tagName === 'TEMPLATE' && n.dataset.k) {
      const k = n.dataset.k;
      if (k === 'for') {
        const list = interp(n.getAttribute('list'), scope) || [];
        const as = n.getAttribute('as') || 'item';
        list.forEach((item, i) => { const s = Object.assign({}, scope, { [as]: item, index: i }); for (const c of n.content.childNodes) renderNode(c, s, out); });
      } else if (k === 'if') {
        if (interp(n.getAttribute('value'), scope)) for (const c of n.content.childNodes) renderNode(c, scope, out);
      } else if (k === 'import') {
        const props = {};
        for (const a of n.attributes) if (!['data-k', 'name'].includes(a.name) && !a.name.startsWith('hint-')) props[a.name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = interp(a.value, scope);
        renderComponent(n.getAttribute('name'), props, out);
      }
      return;
    }
    const el = document.createElement(n.tagName.toLowerCase());
    for (const a of n.attributes) {
      const v = interp(a.value, scope);
      if (/^on/i.test(a.name)) { if (typeof v === 'function') el.addEventListener(a.name.slice(2).replace(/^-/, '').toLowerCase(), (e) => { e.preventDefault(); v(e); }); continue; }
      if (v === false || v == null) continue;
      el.setAttribute(a.name, v === true ? '' : v);
    }
    const kids = n.tagName === 'TEMPLATE' ? n.content.childNodes : n.childNodes;
    for (const c of kids) renderNode(c, scope, el);
    out.appendChild(el);
  }
  let root;
  function rerender() { root.innerHTML = ''; renderComponent(location.pathname.split('/').pop(), {}, root); }
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('body > x-dc').forEach((x) => x.remove());
    root = document.createElement('div'); document.body.appendChild(root); rerender();
  });
})();
