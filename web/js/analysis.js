// Auswertungen über den ganzen Datenstand: Impact-Analyse (Blast Radius) eines Systems.
// Reine Funktionen ohne DOM, damit Ansicht, Kontextdiagramm und Tests dieselbe Logik nutzen.

const byIdMap = (items) => new Map((items || []).map((i) => [i.id, i]));
const list = (data, key) => data[key] || [];

// Was ist betroffen, wenn die Applikation appId ausfällt?
// transitive: Folgewirkung über Schnittstellen weiterverfolgen (Systeme, die Daten von betroffenen Systemen beziehen).
export function impactOf(data, appId, { transitive = true } = {}) {
  const apps = byIdMap(list(data, 'applications'));
  const app = apps.get(appId);
  if (!app) return null;
  const interfaces = list(data, 'interfaces');

  // betroffene Systeme: Bezüger der Daten (mit Stufe), Lieferanten nur als Kontext
  const affectedApps = new Map(); // id -> { app, depth, via }
  const queue = [{ id: appId, depth: 0 }];
  const seen = new Set([appId]);
  while (queue.length) {
    const { id, depth } = queue.shift();
    if (depth >= 1 && !transitive) continue;
    interfaces.filter((i) => i.providerApplicationId === id && i.consumerApplicationId && !seen.has(i.consumerApplicationId))
      .forEach((i) => {
        const target = apps.get(i.consumerApplicationId);
        if (!target) return;
        seen.add(target.id);
        affectedApps.set(target.id, { app: target, depth: depth + 1, via: i });
        queue.push({ id: target.id, depth: depth + 1 });
      });
  }
  const directInterfaces = interfaces.filter((i) => i.providerApplicationId === appId || i.consumerApplicationId === appId);
  const outgoing = directInterfaces.filter((i) => i.providerApplicationId === appId);
  const incoming = directInterfaces.filter((i) => i.consumerApplicationId === appId);

  const dataObjects = byIdMap(list(data, 'dataObjects'));
  const dataIds = new Set(outgoing.flatMap((i) => i.dataObjectIds || []));
  [...affectedApps.values()].forEach((a) => (a.via.dataObjectIds || []).forEach((d) => dataIds.add(d)));

  const impactedAppIds = [appId, ...affectedApps.keys()];
  const capIds = new Set(impactedAppIds.flatMap((id) => apps.get(id).capabilityIds || []));
  const allApps = list(data, 'applications');
  const capabilities = list(data, 'capabilities').filter((c) => capIds.has(c.id)).map((c) => {
    const others = allApps.filter((a) => !impactedAppIds.includes(a.id) && a.lifecycleStatus !== 'Retired' && (a.capabilityIds || []).includes(c.id));
    return { item: c, alternatives: others, noAlternative: others.length === 0 };
  });

  const processIds = new Set(impactedAppIds.flatMap((id) => apps.get(id).processIds || []));
  const processes = list(data, 'processes').filter((p) => processIds.has(p.id) || (p.capabilityIds || []).some((c) => capIds.has(c)))
    .map((p) => ({ item: p, direct: processIds.has(p.id) }));

  const orgIds = new Set(impactedAppIds.flatMap((id) => apps.get(id).organizationIds || []));
  const organizations = list(data, 'organizations').filter((o) => orgIds.has(o.id));
  const projects = list(data, 'projects').filter((p) => (p.applicationIds || []).some((id) => impactedAppIds.includes(id)));
  const aiSystems = list(data, 'aiSystems').filter((s) => impactedAppIds.includes(s.applicationId));
  const decisions = list(data, 'decisions').filter((d) => (d.applicationIds || []).includes(appId));

  return {
    app,
    incoming,
    outgoing,
    affectedApps: [...affectedApps.values()].sort((a, b) => a.depth - b.depth || a.app.name.localeCompare(b.app.name, 'de')),
    dataObjects: [...dataIds].map((id) => dataObjects.get(id)).filter(Boolean),
    capabilities,
    processes,
    organizations,
    projects,
    aiSystems,
    decisions
  };
}
