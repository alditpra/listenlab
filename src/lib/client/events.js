// Bind callbacks to dynamic HTML without inline script, global names, or string evaluation.
// Each render gets opaque IDs. After binding, stable keys support focus restoration.
export function fragmentEvents() {
  const bindings = new Map();
  let bindingID = 0;
  function bind(key,fn) {
    const id = 'b'+(++bindingID);
    bindings.set(id,{key,fn});
    return id;
  }
  function attachHandlers() {
    if (!bindings.size) return;
    for (const type of ['click','input','change','keydown','submit','pointercancel','blur']) {
      const attr = 'data-lab-'+type;
      const seen = new Map();
      for (const el of document.querySelectorAll('['+attr+']')) {
        const id = el.getAttribute(attr);
        const entry = bindings.get(id);
        if (!entry) continue;
        const count = (seen.get(entry.key) || 0) + 1;
        seen.set(entry.key,count);
        el.setAttribute(attr,entry.key+'-'+count);
        el.addEventListener(type,entry.fn);
      }
    }
    bindings.clear();
  }
  return {bind,attachHandlers,clearBindings:()=>bindings.clear()};
}
