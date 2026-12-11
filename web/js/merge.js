// Drei-Wege-Abgleich im Browser (gleich wie app/scenarios.py): Änderungen base -> local werden auf server
// übertragen. Gebraucht, wenn während eines Speicherns weiter bearbeitet wurde und der Server zusammengeführt hat.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byId = (items) => new Map((Array.isArray(items) ? items : []).filter((i) => i && i.id).map((i) => [i.id, i]));
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

export function mergeLocal(base, local, server) {
  const result = clone(server);
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(local || {})]);
  keys.forEach((key) => {
    const lv = local[key];
    if (!Array.isArray(lv) && !Array.isArray(base[key])) {
      if (!same(base[key], lv)) result[key] = clone(lv); // z. B. settings
      return;
    }
    const b = byId(base[key]);
    const l = byId(lv);
    let items = Array.isArray(result[key]) ? result[key] : [];
    const index = new Map(items.map((i, n) => [i && i.id, n]));
    l.forEach((item, id) => { if (!b.has(id) && !index.has(id)) items.push(clone(item)); });
    const drop = new Set([...b.keys()].filter((id) => !l.has(id)));
    l.forEach((item, id) => {
      if (!b.has(id)) return;
      const before = b.get(id);
      const fields = new Set([...Object.keys(before), ...Object.keys(item)]);
      const changed = [...fields].filter((f) => !same(before[f], item[f]));
      if (!changed.length) return;
      if (!index.has(id)) { items.push(clone(item)); return; }
      const target = items[index.get(id)];
      changed.forEach((f) => { if (f in item) target[f] = clone(item[f]); else delete target[f]; });
    });
    if (drop.size) items = items.filter((i) => !(i && drop.has(i.id)));
    result[key] = items;
  });
  return result;
}
