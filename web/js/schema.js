// Fact-Sheet-Typen der App (angelehnt an das SAP-LeanIX-Metamodell) mit ihren Attributen.
// Grundlage für Inventar, Steckbrief, Vollständigkeit, die generischen Erfassungsseiten und Reports.
// Feldarten: text, textarea, select (options), date, number, int (min/max), ref (target), refs (target).

export const LIFECYCLE_STATUSES = ['Plan', 'Active', 'PhaseOut', 'Retired'];
export const PROJECT_STATUSES = ['Planned', 'Active', 'Done'];
export const LEVELS = ['Low', 'Medium', 'High', 'Critical'];
export const STRATEGIC_VALUES = ['Low', 'Medium', 'High'];
export const COMPONENT_CATEGORIES = ['Database', 'Framework', 'OS', 'Middleware', 'Language', 'Infrastructure'];
export const RISK_STATUSES = ['Open', 'Mitigated', 'Accepted'];
export const HOSTING_TYPES = ['On-Premise', 'Private Cloud', 'IaaS', 'PaaS', 'SaaS'];
export const ORGANIZATION_TYPES = ['Geschäftsbereich', 'Abteilung', 'Team', 'Region', 'Gesellschaft', 'Extern'];
export const PROCESS_TYPES = ['Prozess', 'Wertstrom', 'Customer Journey'];
export const OBJECTIVE_STATUSES = ['Geplant', 'Auf Kurs', 'Gefährdet', 'Verfehlt', 'Erreicht'];
export const DATA_CLASSIFICATIONS = ['Öffentlich', 'Intern', 'Vertraulich', 'Streng vertraulich'];
export const INTERFACE_FREQUENCIES = ['Echtzeit', 'Stündlich', 'Täglich', 'Wöchentlich', 'Bei Bedarf'];
export const INTERFACE_TECHNOLOGIES = ['REST', 'SOAP', 'Messaging', 'Datei', 'Datenbank', 'Andere'];
export const TECH_RESOLUTIONS = ['Standard', 'Zulässig', 'Auslaufend', 'Verboten'];
export const LICENSE_MODELS = ['Open Source', 'Kauflizenz', 'Abonnement', 'Eigenentwicklung'];
export const YES_NO = ['Nein', 'Ja'];
// Architekturentscheide, KI-Register, Regulatorik (Marktanalyse 11.12.2026)
export const ADR_STATUSES = ['Vorgeschlagen', 'Akzeptiert', 'Abgelehnt', 'Ersetzt', 'Veraltet'];
export const AI_AUTONOMY = ['Assistenz', 'Teilautonom', 'Autonom'];
export const AI_ACT_CLASSES = ['Unzulässig', 'Hochrisiko', 'Begrenztes Risiko', 'Minimales Risiko', 'Nicht anwendbar'];
export const PROTECTION_NEEDS = ['Normal', 'Hoch', 'Sehr hoch'];
export const ICT_LEVELS = ['A', 'B', 'C'];
export const SYSTEM_TYPES = ['IT', 'OT'];
// Projektphasen mit Von/Bis (Datenversion 5, Wunsch Martin 14.12.2026)
export const PROJECT_PHASES = [
  { key: 'concept', label: 'Konzeptphase', short: 'Konzept', cls: 'phase-concept' },
  { key: 'procurement', label: 'Beschaffungsphase', short: 'Beschaffung', cls: 'phase-procurement' },
  { key: 'realization', label: 'Realisierungsphase', short: 'Realisierung', cls: 'phase-realization' }
];
export const PHASE_KEYS = PROJECT_PHASES.flatMap((p) => [`${p.key}From`, `${p.key}To`]);
export const CAPABILITY_ROADMAP_STATUSES = ['Geplant', 'In Umsetzung', 'Umgesetzt', 'Zurückgestellt'];

// Felder, die jedes Fact Sheet zusätzlich hat (im Steckbrief bearbeitbar).
export const COMMON_FIELDS = [
  { key: 'responsible', label: 'Verantwortlich', kind: 'text' },
  { key: 'accountable', label: 'Rechenschaftspflichtig', kind: 'text' },
  { key: 'tags', label: 'Tags', kind: 'tags' },
  { key: 'notes', label: 'Bemerkungen', kind: 'textarea' }
];

export const FACT_SHEETS = [
  {
    collection: 'objectives', label: 'Strategisches Ziel', plural: 'Strategische Ziele', route: '/objectives', generic: true,
    hint: 'Unternehmensziele, an denen sich Initiativen und Capabilities ausrichten.',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' },
      { key: 'kpi', label: 'Messgrösse (KPI)', kind: 'text' },
      { key: 'targetDate', label: 'Zieldatum', kind: 'date' },
      { key: 'status', label: 'Status', kind: 'select', options: OBJECTIVE_STATUSES, default: 'Geplant' },
      { key: 'progress', label: 'Fortschritt (%)', kind: 'int', min: 0, max: 100 },
      { key: 'capabilityIds', label: 'Capabilities', kind: 'refs', target: 'capabilities' },
      { key: 'projectIds', label: 'Projekte', kind: 'refs', target: 'projects' }
    ]
  },
  {
    collection: 'capabilities', label: 'Business Capability', plural: 'Business Capabilities', route: '/capabilities',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'parentId', label: 'Übergeordnet', kind: 'ref', target: 'capabilities' },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' },
      { key: 'maturity', label: 'Reifegrad (1-5)', kind: 'int', min: 1, max: 5, extra: true },
      { key: 'strategicImportance', label: 'Strategische Bedeutung', kind: 'select', options: LEVELS, extra: true },
      { key: 'targetMaturity', label: 'Zielreifegrad (1-5)', kind: 'int', min: 1, max: 5, extra: true },
      { key: 'plannedStart', label: 'Ausbau ab', kind: 'date', extra: true },
      { key: 'plannedEnd', label: 'Ausbau bis', kind: 'date', extra: true },
      { key: 'roadmapStatus', label: 'Roadmap-Status', kind: 'select', options: CAPABILITY_ROADMAP_STATUSES, extra: true }
    ]
  },
  {
    collection: 'processes', label: 'Prozess / Wertstrom', plural: 'Prozesse & Wertströme', route: '/processes', generic: true,
    hint: 'Geschäftsprozesse in bis zu 3 Ebenen, Wertströme und Customer Journeys mit den unterstützenden Capabilities. Eine Capability darf in mehreren Prozessen vorkommen.',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'type', label: 'Art', kind: 'select', options: PROCESS_TYPES, default: 'Prozess' },
      { key: 'parentId', label: 'Übergeordneter Prozess', kind: 'ref', target: 'processes', maxDepth: 3 },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' },
      { key: 'capabilityIds', label: 'Capabilities', kind: 'refs', target: 'capabilities' }
    ]
  },
  {
    collection: 'organizations', label: 'Organisation', plural: 'Organisationen', route: '/organizations', generic: true,
    hint: 'Geschäftsbereiche, Abteilungen, Teams und Regionen – wer nutzt welche Applikation.',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'type', label: 'Art', kind: 'select', options: ORGANIZATION_TYPES, default: 'Abteilung' },
      { key: 'parentId', label: 'Übergeordnet', kind: 'ref', target: 'organizations' },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' },
      { key: 'headcount', label: 'Mitarbeitende', kind: 'int', min: 0 }
    ]
  },
  {
    collection: 'domains', label: 'Domain', plural: 'Domains', route: '/domains', generic: true,
    hint: 'Oberste Gliederung der Landschaft (z. B. Market, Grid, Corporate, IT). Jedes Segment gehört zu einer Domain.',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' }
    ]
  },
  {
    collection: 'segments', label: 'Segment', plural: 'Segmente', route: '/segments',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'domainId', label: 'Domain', kind: 'ref', target: 'domains', extra: true },
      { key: 'description', label: 'Beschreibung', kind: 'textarea', extra: true }
    ]
  },
  {
    collection: 'applications', label: 'Applikation', plural: 'Applikationen', route: '/applications',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' },
      { key: 'owner', label: 'Owner', kind: 'text' },
      { key: 'lifecycleStatus', label: 'Lifecycle-Status', kind: 'select', options: LIFECYCLE_STATUSES },
      { key: 'lifecycleDates.planned', label: 'Geplant', kind: 'date' },
      { key: 'lifecycleDates.activeFrom', label: 'Aktiv ab', kind: 'date' },
      { key: 'lifecycleDates.phaseOutFrom', label: 'Phase-Out ab', kind: 'date' },
      { key: 'lifecycleDates.retiredFrom', label: 'Retired ab', kind: 'date' },
      { key: 'businessCriticality', label: 'Geschäftskritikalität', kind: 'select', options: LEVELS },
      { key: 'technicalFit', label: 'Technical Fit', kind: 'int', min: 1, max: 5 },
      { key: 'businessFit', label: 'Business Fit', kind: 'int', min: 1, max: 5 },
      { key: 'annualCost', label: 'Jahreskosten', kind: 'number', min: 0 },
      { key: 'hostingType', label: 'Betriebsart', kind: 'select', options: HOSTING_TYPES, extra: true },
      { key: 'userCount', label: 'Anzahl Nutzende', kind: 'int', min: 0, extra: true },
      { key: 'url', label: 'Link (URL)', kind: 'text', extra: true },
      { key: 'segmentId', label: 'Segment', kind: 'ref', target: 'segments' },
      { key: 'successorApplicationId', label: 'Nachfolger', kind: 'ref', target: 'applications' },
      { key: 'capabilityIds', label: 'Capabilities', kind: 'refs', target: 'capabilities' },
      { key: 'processIds', label: 'Unterstützte Prozesse', kind: 'refs', target: 'processes', extra: true },
      { key: 'organizationIds', label: 'Nutzende Organisationen', kind: 'refs', target: 'organizations', extra: true },
      { key: 'platformId', label: 'Plattform', kind: 'ref', target: 'platforms', extra: true },
      { key: 'vendorIds', label: 'Vendoren', kind: 'refs', target: 'vendors' },
      { key: 'componentIds', label: 'IT-Komponenten', kind: 'refs', target: 'components' },
      // Verträge und Fristen
      { key: 'contractEnd', label: 'Vertragsende', kind: 'date', extra: true, group: 'Vertrag' },
      { key: 'noticeMonths', label: 'Kündigungsfrist (Monate)', kind: 'int', min: 0, max: 60, extra: true, group: 'Vertrag' },
      { key: 'licenseCost', label: 'Lizenzkosten pro Jahr', kind: 'number', min: 0, extra: true, group: 'Vertrag' },
      { key: 'procurementStart', label: 'Start Beschaffung Nachfolgelösung', kind: 'date', extra: true, group: 'Vertrag' },
      // Energie-Regulatorik (IKT-Minimalstandard, ISG)
      { key: 'systemType', label: 'IT oder OT', kind: 'select', options: SYSTEM_TYPES, extra: true, group: 'Regulatorik' },
      { key: 'protectionNeed', label: 'Schutzbedarf', kind: 'select', options: PROTECTION_NEEDS, extra: true, group: 'Regulatorik' },
      { key: 'ictLevel', label: 'Schutzniveau IKT-Minimalstandard', kind: 'select', options: ICT_LEVELS, extra: true, group: 'Regulatorik' },
      { key: 'criticalInfrastructure', label: 'Kritische Infrastruktur', kind: 'select', options: YES_NO, extra: true, group: 'Regulatorik' },
      { key: 'rtoHours', label: 'RTO (Stunden)', kind: 'number', min: 0, extra: true, group: 'Regulatorik' },
      { key: 'rpoHours', label: 'RPO (Stunden)', kind: 'number', min: 0, extra: true, group: 'Regulatorik' },
      { key: 'emergencyContact', label: 'Notfall-Kontakt', kind: 'text', extra: true, group: 'Regulatorik' }
    ]
  },
  {
    collection: 'platforms', label: 'Plattform', plural: 'Plattformen', route: '/platforms', generic: true,
    hint: 'Gruppierung von Applikationen zu technischen oder fachlichen Plattformen (z. B. ERP, Datenplattform).',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' },
      { key: 'lifecycleStatus', label: 'Lifecycle-Status', kind: 'select', options: LIFECYCLE_STATUSES, default: 'Active' }
    ]
  },
  {
    collection: 'interfaces', label: 'Schnittstelle', plural: 'Schnittstellen', route: '/interfaces', generic: true,
    hint: 'Datenflüsse zwischen Applikationen: wer liefert, wer bezieht, welche Daten, wie oft und womit.',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'providerApplicationId', label: 'Liefernde Applikation', kind: 'ref', target: 'applications', required: true },
      { key: 'consumerApplicationId', label: 'Beziehende Applikation', kind: 'ref', target: 'applications', required: true },
      { key: 'dataObjectIds', label: 'Datenobjekte', kind: 'refs', target: 'dataObjects' },
      { key: 'technology', label: 'Technologie', kind: 'select', options: INTERFACE_TECHNOLOGIES, default: 'REST' },
      { key: 'frequency', label: 'Häufigkeit', kind: 'select', options: INTERFACE_FREQUENCIES, default: 'Täglich' },
      { key: 'businessCriticality', label: 'Kritikalität', kind: 'select', options: LEVELS, default: 'Medium' },
      { key: 'componentIds', label: 'IT-Komponenten', kind: 'refs', target: 'components' },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' }
    ]
  },
  {
    collection: 'dataObjects', label: 'Datenobjekt', plural: 'Datenobjekte', route: '/data-objects', generic: true,
    hint: 'Fachliche Datenobjekte (z. B. Kunde, Messwert) mit Schutzbedarf.',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'parentId', label: 'Übergeordnet', kind: 'ref', target: 'dataObjects' },
      { key: 'classification', label: 'Klassifizierung', kind: 'select', options: DATA_CLASSIFICATIONS, default: 'Intern' },
      { key: 'personalData', label: 'Personendaten', kind: 'select', options: ['Nein', 'Ja'], default: 'Nein' },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' }
    ]
  },
  {
    collection: 'components', label: 'IT-Komponente', plural: 'IT-Komponenten', route: '/obsolescence',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'category', label: 'Kategorie', kind: 'select', options: COMPONENT_CATEGORIES },
      { key: 'techCategoryId', label: 'Technologie-Kategorie', kind: 'ref', target: 'techCategories', extra: true },
      { key: 'resolution', label: 'Technologie-Bewertung', kind: 'select', options: TECH_RESOLUTIONS, extra: true },
      { key: 'vendorId', label: 'Hersteller', kind: 'ref', target: 'vendors', extra: true },
      { key: 'version', label: 'Version', kind: 'text', extra: true },
      { key: 'licenseModel', label: 'Lizenzmodell', kind: 'select', options: LICENSE_MODELS, extra: true },
      { key: 'eolDate', label: 'End-of-Life', kind: 'date' },
      { key: 'eosDate', label: 'End-of-Support', kind: 'date' },
      { key: 'riskNotes', label: 'Risiko-Notizen', kind: 'textarea' }
    ]
  },
  {
    collection: 'techCategories', label: 'Technologie-Kategorie', plural: 'Technologie-Kategorien', route: '/tech-categories', generic: true,
    hint: 'Gliederung der IT-Komponenten (Tech-Stack), z. B. Datenbanken > Relational.',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'parentId', label: 'Übergeordnet', kind: 'ref', target: 'techCategories' },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' }
    ]
  },
  {
    collection: 'vendors', label: 'Vendor', plural: 'Vendoren', route: '/vendors',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'criticality', label: 'Kritikalität', kind: 'select', options: LEVELS },
      { key: 'qualityRating', label: 'Qualität', kind: 'int', min: 0, max: 5 },
      { key: 'contractEnd', label: 'Vertragsende', kind: 'date' },
      { key: 'annualCost', label: 'Jahreskosten', kind: 'number', min: 0 },
      { key: 'contactPerson', label: 'Ansprechperson', kind: 'text', extra: true },
      { key: 'website', label: 'Website', kind: 'text', extra: true },
      { key: 'noticeMonths', label: 'Kündigungsfrist (Monate)', kind: 'int', min: 0, max: 60, extra: true }
    ]
  },
  {
    collection: 'projects', label: 'Projekt', plural: 'Projekte', route: '/projects',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' },
      { key: 'status', label: 'Status', kind: 'select', options: PROJECT_STATUSES },
      { key: 'startDate', label: 'Start', kind: 'date' },
      { key: 'endDate', label: 'Ende', kind: 'date' },
      { key: 'budget', label: 'Budget', kind: 'number', min: 0, extra: true },
      { key: 'projectManager', label: 'Projektleitung', kind: 'text', extra: true },
      { key: 'progress', label: 'Fortschritt (%)', kind: 'int', min: 0, max: 100, extra: true },
      { key: 'strategicValue', label: 'Strategischer Wert', kind: 'select', options: STRATEGIC_VALUES },
      { key: 'riskLevel', label: 'Risiko', kind: 'select', options: STRATEGIC_VALUES },
      { key: 'capabilityIds', label: 'Capabilities', kind: 'refs', target: 'capabilities' },
      { key: 'applicationIds', label: 'Applikationen', kind: 'refs', target: 'applications' },
      // Projektphasen (Datenversion 5)
      ...PROJECT_PHASES.flatMap((p) => [
        { key: `phaseDates.${p.key}From`, label: `${p.label} von`, kind: 'date', extra: true, group: 'Phasen' },
        { key: `phaseDates.${p.key}To`, label: `${p.label} bis`, kind: 'date', extra: true, group: 'Phasen' }
      ])
    ]
  },
  {
    collection: 'epics', label: 'Epic', plural: 'Epics', route: '/epics',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' },
      { key: 'startDate', label: 'Start', kind: 'date' },
      { key: 'endDate', label: 'Ende', kind: 'date' },
      { key: 'status', label: 'Status', kind: 'select', options: PROJECT_STATUSES, extra: true },
      { key: 'capabilityIds', label: 'Capabilities', kind: 'refs', target: 'capabilities' },
      { key: 'applicationIds', label: 'Applikationen', kind: 'refs', target: 'applications' },
      { key: 'projectIds', label: 'Projekte', kind: 'refs', target: 'projects' }
    ]
  },
  {
    collection: 'riskFindings', label: 'Risiko', plural: 'Risiken', route: '/risks', nameKey: 'title',
    fields: [
      { key: 'title', label: 'Titel', kind: 'text', required: true },
      { key: 'severity', label: 'Schweregrad', kind: 'select', options: LEVELS },
      { key: 'status', label: 'Status', kind: 'select', options: RISK_STATUSES },
      { key: 'description', label: 'Beschreibung', kind: 'textarea' },
      { key: 'probability', label: 'Eintrittswahrscheinlichkeit', kind: 'select', options: LEVELS, extra: true },
      { key: 'mitigation', label: 'Massnahmen', kind: 'textarea', extra: true },
      { key: 'dueDate', label: 'Fällig bis', kind: 'date', extra: true }
    ]
  },
  {
    collection: 'decisions', label: 'Architekturentscheid', plural: 'Architekturentscheide', route: '/decisions', generic: true,
    autoCode: 'ADR',
    hint: 'Architekturentscheide (ADR) mit fester Nummer: Kontext, geprüfte Optionen, Entscheid und Folgen, verknüpft mit Applikationen, Capabilities und Projekten.',
    fields: [
      { key: 'code', label: 'Nummer', kind: 'text', readonly: true },
      { key: 'name', label: 'Titel', kind: 'text', required: true },
      { key: 'status', label: 'Status', kind: 'select', options: ADR_STATUSES, default: 'Vorgeschlagen' },
      { key: 'decisionDate', label: 'Entschieden am', kind: 'date' },
      { key: 'context', label: 'Kontext und Problem', kind: 'textarea' },
      { key: 'options', label: 'Geprüfte Optionen', kind: 'textarea' },
      { key: 'decision', label: 'Entscheid', kind: 'textarea' },
      { key: 'consequences', label: 'Folgen', kind: 'textarea' },
      { key: 'applicationIds', label: 'Applikationen', kind: 'refs', target: 'applications' },
      { key: 'capabilityIds', label: 'Capabilities', kind: 'refs', target: 'capabilities' },
      { key: 'projectIds', label: 'Projekte', kind: 'refs', target: 'projects' },
      { key: 'supersededById', label: 'Ersetzt durch', kind: 'ref', target: 'decisions' }
    ]
  },
  {
    collection: 'aiSystems', label: 'KI-System', plural: 'KI-Register', route: '/ai-systems', generic: true,
    hint: 'KI-Systeme und Agenten mit Anbieter, Modell, Autonomiegrad, Daten, Risiko und Klasse nach EU AI Act.',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'description', label: 'Zweck', kind: 'textarea' },
      { key: 'provider', label: 'Anbieter', kind: 'text' },
      { key: 'model', label: 'Modell', kind: 'text' },
      { key: 'autonomy', label: 'Autonomiegrad', kind: 'select', options: AI_AUTONOMY, default: 'Assistenz' },
      { key: 'dataClassification', label: 'Verarbeitete Daten', kind: 'select', options: DATA_CLASSIFICATIONS, default: 'Intern' },
      { key: 'riskLevel', label: 'Risiko', kind: 'select', options: LEVELS, default: 'Medium' },
      { key: 'aiActClass', label: 'Klasse EU AI Act', kind: 'select', options: AI_ACT_CLASSES, default: 'Minimales Risiko' },
      { key: 'lifecycleStatus', label: 'Lifecycle-Status', kind: 'select', options: LIFECYCLE_STATUSES, default: 'Active' },
      { key: 'annualCost', label: 'Kosten pro Jahr', kind: 'number', min: 0 },
      { key: 'applicationId', label: 'Läuft in Applikation', kind: 'ref', target: 'applications' },
      { key: 'capabilityIds', label: 'Capabilities', kind: 'refs', target: 'capabilities' }
    ]
  },
  {
    collection: 'zielbilder', label: 'Zielbild', plural: 'Zielbilder', route: '/zielbild',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'targetDate', label: 'Zieldatum', kind: 'date' },
      { key: 'description', label: 'Beschreibung', kind: 'textarea', extra: true }
    ]
  }
];

export const DEFAULT_DOMAINS = [
  { name: 'Market', description: 'Energiemarkt, Handel und Abrechnung mit Marktpartnern.' },
  { name: 'Grid', description: 'Betrieb, Planung und Instandhaltung des Netzes.' },
  { name: 'Corporate', description: 'Unterstützende Funktionen wie Finanzen und Personal.' },
  { name: 'IT', description: 'Daten, Plattformen und IT-Betrieb.' }
];
// Standard-Segmente und ihre Domain (für die automatische Zuordnung bestehender Daten).
export const SEGMENT_DOMAIN = {
  'System Operations': 'Grid', 'Operational Planning & Optimization': 'Grid', 'Market Operations': 'Market',
  'Data & Development': 'IT', 'Corporate Services': 'Corporate'
};

export const MAX_PROCESS_LEVELS = 3;

// Ebene eines Objekts in seiner Hierarchie (1 = oberste)
export function depthOf(items, id) {
  const byId = new Map(items.map((i) => [i.id, i]));
  let depth = 0;
  const seen = new Set();
  let cur = byId.get(id);
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    depth += 1;
    cur = cur.parentId ? byId.get(cur.parentId) : null;
  }
  return depth;
}

// Anzahl Ebenen unterhalb eines Objekts (0 = keine Kinder)
export function subtreeHeight(items, id, seen = new Set()) {
  if (seen.has(id)) return 0;
  seen.add(id);
  const kids = items.filter((i) => i.parentId === id);
  return kids.length ? 1 + Math.max(...kids.map((k) => subtreeHeight(items, k.id, seen))) : 0;
}

export function isDescendant(items, candidateId, ancestorId) {
  const byId = new Map(items.map((i) => [i.id, i]));
  let cur = byId.get(candidateId);
  const seen = new Set();
  while (cur && cur.parentId && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.parentId === ancestorId) return true;
    cur = byId.get(cur.parentId);
  }
  return false;
}

export const NEW_COLLECTIONS = FACT_SHEETS.filter((f) => f.generic).map((f) => f.collection);

export function sheetFor(collection) {
  return FACT_SHEETS.find((f) => f.collection === collection);
}

export function nameOf(item, sheet) {
  return item ? String(item[sheet?.nameKey || 'name'] ?? '') : '';
}

export function getValue(item, key) {
  if (!key.includes('.')) return item[key];
  const [outer, inner] = key.split('.');
  return (item[outer] || {})[inner];
}

export function setValue(item, key, value) {
  if (!key.includes('.')) { item[key] = value; return; }
  const [outer, inner] = key.split('.');
  item[outer] = { ...(item[outer] || {}), [inner]: value };
}

export function isFilled(value) {
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null && value !== '' && value !== 0;
}

// Vollständigkeit 0..100 über die Attribute des Typs plus Verantwortlich (wie die Completion in LeanIX).
// Folgefelder, die nur in bestimmten Phasen Sinn ergeben (Phase-Out, Retired, Nachfolger), zählen nicht.
const OPTIONAL_KEYS = new Set(['parentId', 'lifecycleDates.phaseOutFrom', 'lifecycleDates.retiredFrom',
  'successorApplicationId', 'eosDate', 'riskNotes', 'platformId', 'componentIds', 'url', 'website', 'dueDate',
  // Verträge und Regulatorik haben eigene Prüflisten (Verträge & Fristen, Regulatorik)
  'contractEnd', 'noticeMonths', 'licenseCost', 'systemType', 'protectionNeed', 'ictLevel', 'criticalInfrastructure',
  'rtoHours', 'rpoHours', 'emergencyContact', 'supersededById', 'decisionDate', 'code', 'applicationId', 'procurementStart',
  ...PHASE_KEYS.map((k) => `phaseDates.${k}`)]);

// Aktualität: ein Objekt gilt als veraltet, wenn es länger als CONFIRM_MONTHS nicht bestätigt wurde.
export const CONFIRM_MONTHS = 12;
export function freshness(item, now = new Date()) {
  if (!item.confirmedAt) return { state: 'never', label: 'nie bestätigt' };
  const d = new Date(item.confirmedAt);
  const limit = new Date(d.getFullYear(), d.getMonth() + CONFIRM_MONTHS, d.getDate());
  return limit < now ? { state: 'stale', label: `veraltet (bestätigt ${item.confirmedAt})` } : { state: 'ok', label: `bestätigt ${item.confirmedAt}${item.confirmedBy ? ` von ${item.confirmedBy}` : ''}` };
}

// Pflichtfelder je Typ: vom Mandanten festgelegt (Einstellung im Datenstand), sonst alle üblichen Attribute.
let requiredOverride = {};
export function setRequiredFields(map) {
  requiredOverride = map && typeof map === 'object' ? map : {};
}
export function defaultRequiredKeys(sheet) {
  return sheet.fields.filter((f) => !OPTIONAL_KEYS.has(f.key) && !f.readonly).map((f) => f.key).concat(['responsible']);
}
export function requiredKeys(sheet) {
  const custom = requiredOverride[sheet.collection];
  return Array.isArray(custom) && custom.length ? custom : defaultRequiredKeys(sheet);
}

export function completeness(item, sheet) {
  const keys = requiredKeys(sheet);
  const missing = keys.filter((k) => !isFilled(getValue(item, k)));
  const score = Math.round(((keys.length - missing.length) / keys.length) * 100);
  const labels = missing.map((k) => (sheet.fields.find((f) => f.key === k) || COMMON_FIELDS.find((f) => f.key === k) || { label: k }).label);
  return { score, missing: labels };
}

// Alle Verweise auf ein Objekt (eingehende Beziehungen) über alle Fact-Sheet-Typen.
export function incomingRelations(data, collection, id) {
  const out = [];
  FACT_SHEETS.forEach((sheet) => {
    (data[sheet.collection] || []).forEach((item) => {
      sheet.fields.forEach((f) => {
        if ((f.kind === 'ref' || f.kind === 'refs') && f.target === collection) {
          const v = getValue(item, f.key);
          if (v === id || (Array.isArray(v) && v.includes(id))) out.push({ sheet, item, field: f });
        }
      });
    });
  });
  (data.riskFindings || []).forEach((r) => {
    const target = r.targetType === 'component' ? 'components' : 'applications';
    if (target === collection && r.targetId === id) out.push({ sheet: sheetFor('riskFindings'), item: r, field: { label: 'Betrifft' } });
  });
  (data.zielbilder || []).forEach((z) => {
    if ((z.entries || []).some((e) => e.capabilityId === id || e.applicationId === id)) {
      out.push({ sheet: sheetFor('zielbilder'), item: z, field: { label: 'Zuordnung' } });
    }
  });
  return out;
}
