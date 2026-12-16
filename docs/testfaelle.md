# Testfälle MythenApp

Stand 16.12.2026. Alle Tests laufen im CI bei jedem Push und Pull Request; das Image für agadi.ch wird nur gebaut,
wenn alle Teile grün sind.

- **Server-Tests** (pytest): `python -m pytest -q` – 121 Tests. Die Suite schlägt fehl, wenn ein API-Endpunkt in
  keinem Test aufgerufen wird (`tests/conftest.py`, Endpunkt-Abdeckung).
- **Server-Tests gegen Postgres** (Azure Databricks / Lakebase): dieselbe Suite mit
  `MYTHEN_TEST_PG_DSN="host=localhost user=postgres password=postgres dbname=mythen"`; im CI Job `test-postgres`
  (Postgres 17, Python 3.11 wie auf Databricks). Nur die zwei Tests der Datei-Sicherungen werden dort übersprungen.
- **Browser-Tests** (Playwright): `node e2e/run.mjs` – startet einen eigenen Server mit Wegwerf-Datenbank.
  Lokal: `PYTHON=.venv/bin/python node e2e/run.mjs` (Playwright muss installiert sein).

## Anmeldung, Sitzungen, Konto (`tests/test_auth.py`, `tests/test_security.py`)

| Test | Prüft |
|---|---|
| test_healthz, test_index_served | Gesundheitscheck, App-Seite mit CSP |
| test_api_requires_login | Ohne Anmeldung 401 |
| test_login_wrong_password_and_throttle | 5 Fehlversuche je Benutzer → 429 |
| test_password_spraying_is_throttled_per_address | 20 Fehlversuche je Adresse über viele Namen → 429 |
| test_throttle_table_is_bounded | Speicher für Fehlversuche begrenzt |
| test_unknown_user, test_login_does_not_reveal_usernames | Gleiche Antwort für unbekannte Namen und falsche Passwörter |
| test_logout, test_forged_and_expired_sessions | Abmelden, gefälschte und abgelaufene Sitzungen |
| test_session_cookie_flags | Cookie HttpOnly, Secure, SameSite=Strict, Pfad /mythen; nur Hash gespeichert |
| test_csrf_header_required | Änderungen nur mit Header X-Mythen |
| test_must_change_password | Einmalpasswort sperrt alles ausser Passwortwechsel; Passwortregeln |
| test_password_change_ends_other_sessions | Passwortwechsel beendet andere Sitzungen |
| test_locking_and_reset_end_sessions | Sperren und Zurücksetzen beenden Sitzungen |
| test_cli_create_admin | Kommandozeile: Admin anlegen, Passwort zurücksetzen, Benutzer auflisten |
| test_me_lists_own_tenants | Nur eigene Mandanten sichtbar |

## Rechte und Mandanten (`tests/test_security.py`, `tests/test_tenants.py`, `tests/test_users.py`)

| Test | Prüft |
|---|---|
| test_role_matrix_for_every_tenant_endpoint | Leser/Bearbeiter/Admin an jedem Mandanten-Endpunkt |
| test_other_tenant_is_invisible | IDOR: fremde Mandanten, Verlaufs- und Benutzer-IDs → 404 |
| test_system_endpoints_only_for_superadmin | System-Endpunkte nur für Systemadmins |
| test_mass_assignment_ignored | Zusätzliche Felder (isSuperadmin) wirken nicht |
| test_tenant_isolation, test_superadmin_manages_tenants, test_delete_tenant_keeps_all_accounts | Mandanten anlegen, umbenennen, löschen (Konten bleiben), trennen |
| test_only_admins_manage_users … test_superadmin_accounts | Benutzerverwaltung, letzter Admin, Selbstschutz |
| test_tenant_user_list_shows_system_admins | Benutzerliste im Mandanten zeigt auch Systemadmins (nur lesend) |
| test_superadmin_sets_access_per_tenant | Alle Konten & Zugriff: Konto mit Rollen je Mandant anlegen, Zugriff geben, ändern, entziehen; nur Systemadmins; Fehlerfälle |
| test_new_tenant_copies_access | Neuer Mandant übernimmt Benutzer und Rollen eines bestehenden Mandanten |

## Konten werden nie gelöscht (`tests/test_accounts_kept.py`, Entscheid 10.12.2026)

| Test | Prüft |
|---|---|
| test_no_code_deletes_accounts | Kein Code löscht Zeilen der Tabelle users |
| test_docker_keeps_database_in_volume | Datenbank liegt im Docker-Volume /data (überlebt Updates) |
| test_updates_and_data_changes_keep_accounts | Neustart, Musterdaten, Excel-Import, Wiederherstellen, Entfernen aus Mandant, Systemadmin entziehen, Mandant löschen: alle Konten bleiben; Konto-Löschen gibt es nicht (405) |

## Daten, Verlauf, Musterdaten (`tests/test_data.py`, `tests/test_tenants.py`)

| Test | Prüft |
|---|---|
| test_viewer_reads_but_cannot_write, test_editor_saves_and_conflict | Speichern, Versionskonflikt (409) |
| test_invalid_dataset_rejected, test_dataset_size_and_shape_limits | Ungültige, zu grosse oder kaputte Daten |
| test_dataset_is_stored_verbatim_and_returned_as_json | Skript-Code bleibt Text |
| test_history_and_restore | Verlauf und Wiederherstellen |
| test_sample_loads_every_collection_and_value | Musterdaten: alle Bereiche, alle Listenwerte, alle Attribute inkl. Domains, Zusatzattribute, Bemerkungen |
| test_old_dataset_gets_new_lists, test_migration_from_single_tenant, test_fresh_database_has_sample_tenant | Übernahme älterer Daten |

## Excel (`tests/test_excel.py`, `tests/test_security.py`)

| Test | Prüft |
|---|---|
| test_roundtrip_keeps_everything, test_sample_roundtrip_keeps_every_attribute | Export → Import verliert kein Attribut |
| test_template_has_all_sheets, test_template_import_is_empty_but_valid | Vorlage |
| test_check_then_apply, test_import_keeps_comments | Prüfen, Übernehmen, Kommentare bleiben |
| test_errors_are_reported_and_nothing_applied, test_lenient_formats | Fehlermeldungen mit Blatt und Zeile, tolerante Formate |
| test_capability_cycle_detected, test_hierarchy_cycle_in_new_sheets | Kreise in Hierarchien |
| test_interface_needs_both_applications_and_no_self_loop, test_segment_domain_column, test_tags_and_responsible_columns | Neue Spalten |
| test_missing_sheet_warns_and_bad_file, test_upload_size_limit | Fehlende Blätter, falsche Datei, Grösse |
| test_process_levels_limited_to_three, test_sample_processes_have_three_levels_and_shared_capabilities | Geschäftsprozesse höchstens 3 Ebenen; Capabilities in mehreren Prozessen |
| test_process_file_has_only_process_sheet, test_process_export_in_tree_order_with_level | Eigene Prozess-Datei: nur Blatt «Prozesse», Baum-Reihenfolge, Spalte Ebene |
| test_process_import_replaces_only_processes | Prozess-Import ersetzt nur Prozesse, ordnet Capabilities über Namen zu, behält Kommentare, entfernt verwaiste Verweise |
| test_process_import_errors_and_rights, test_process_import_conflict_when_data_changed | Fehler (unbekannte Capability, 4. Ebene), Rechte, Konflikt bei gleichzeitiger Änderung |
| test_process_excel_with_realistic_volume | Prozess-Excel mit 10 / 50 / 200 Prozessen vollständig und schnell |
| test_capability_roadmap_columns | Capability-Roadmap: Musterdaten L0–L3, Spalten Zielreifegrad, Ausbau ab/bis, Roadmap-Status hin und zurück, Fehler bei ungültigen Werten |
| test_excel_export_neutralises_formulas | Formel-Injektion (Pen-Test-Befund P-01) |
| test_excel_xxe_and_entity_expansion_blocked, test_excel_garbage_and_zip_bomb | XXE, Billion Laughs, Zip-Bombe, Datenmüll |

## Server-Härtung (`tests/test_security.py`)

| Test | Prüft |
|---|---|
| test_security_headers, test_hsts_only_with_secure_cookie | CSP, X-Frame-Options, nosniff, Referrer-, Permissions-Policy, HSTS |
| test_no_api_docs, test_no_path_traversal | Keine API-Doku, kein Zugriff auf Quellcode oder Datenbank |
| test_validation_errors_do_not_echo_input | Fehlermeldungen geben keine gesendeten Werte zurück (P-03) |
| test_no_server_banner_configured | Kein Server-Banner (P-04) |

## Marktanalyse-Vorschläge (`tests/test_market_analysis.py`, 11.12.2026)

| Test | Prüft |
|---|---|
| test_sample_has_decisions_ai_contracts_and_regulatory_values | Musterdaten: alle ADR-Status, Autonomiegrade, EU-AI-Act-Klassen, Schutzbedarf/-niveau, IT/OT, Verträge, bewusste Lücken, bestätigte und unbestätigte Objekte, gültige Verweise |
| test_excel_roundtrip_new_sheets_and_columns | Excel-Blätter «Architekturentscheide», «KI-Register», neue Spalten (Vertrag, Regulatorik, Bestätigt am/von) hin und zurück; Mandanten-Einstellungen bleiben beim Import |
| test_excel_numbers_new_decisions | Architekturentscheide ohne Nummer bekommen die nächste freie ADR-Nummer |
| test_reference_model_levels_and_merge | Referenzmodell Energie: höchstens L0–L2, Ergänzen ohne Doppelte, zweites Ergänzen fügt nichts hinzu |
| test_tenant_with_energy_template_and_add_endpoint | Mandant mit Startvorlage Energie; Ergänzen nur ab Bearbeiter, im Protokoll |
| test_archimate_export_is_valid_exchange_format | ArchiMate-Austauschformat: eindeutige Kennungen, erlaubte Beziehungstypen, alle Verweise gültig, Reihenfolge laut Schema, Kontextsichten |
| test_archimate_endpoint | Export ab Leser, fremder Mandant 404 |
| test_merge_applies_scenario_changes_onto_newer_ist | Szenario-Übernahme überträgt neue, geänderte und entfernte Objekte auf ein neueres Ist, entfernt verwaiste Verweise |
| test_merge_reports_conflicts | Konflikte bei gleichem Feld und bei «entfernt vs. geändert» |
| test_scenario_lifecycle | Szenario anlegen, bearbeiten (Versionsprüfung), Ist unverändert, vergleichen, Konflikt → 409, mit Bestätigung übernehmen, danach gesperrt; Rollen (Leser/Bearbeiter/Admin) und IDOR mit fremdem Mandanten |
| test_scenario_limit_and_validation | Höchstens 20 Szenarien je Mandant, Namen und Daten werden geprüft |

## Betrieb (`tests/test_betrieb.py`, `tests/test_data.py`, 11.12.2026)

| Test | Prüft |
|---|---|
| test_editor_saves_and_conflict | Speichern auf älterem Stand wird zusammengeführt (beide Änderungen bleiben); unbekannter Stand → 409 |
| test_concurrent_edits_of_the_same_field | Gleiches Feld: zuletzt Gespeichertes gilt, Konflikt mit beiden Werten gemeldet; verschiedene Felder bleiben beide; geändert vs. gelöscht |
| test_state_endpoint_for_open_browsers | Abfrage für offene Browser: Version, wer zuletzt gespeichert hat, App-Version; Rollen und fremder Mandant |
| test_build_changes_with_code | Neue App-Version ändert die Kennung |
| test_backup_before_update_daily_weekly_and_pruning | Sicherung vor Update nur bei neuem Code, Tages- und Wochensicherung, Aufbewahrung, Sicherung ist lesbar und vollständig |
| test_restore_brings_back_old_state_and_saves_current | Zurückspielen im laufenden Betrieb, Stand davor wird gesichert, ungültige Namen abgelehnt |
| test_backup_endpoints_only_for_system_admins | Sicherungen ansehen und auslösen nur als Systemadmin, im Protokoll |
| test_release_from_test_system | Freigabe-Knopf: nur Systemadmin, nur Testumgebung mit Commit und Token, startet freigabe.yml für genau diesen Commit, Token nie in Antworten, Drosselung, Protokoll |
| test_environment_label_for_test_system | Testumgebung meldet ihren Namen in `/healthz` (roter Balken), das echte System nicht |

## Azure Databricks (`tests/test_databricks.py`, 16.12.2026)

| Test | Prüft |
|---|---|
| test_sso_requires_proxy_identity | Ohne Databricks-Anmeldung (Header) 401; ungültige Namen abgelehnt |
| test_sso_creates_account_on_first_visit | Konto beim ersten Besuch, E-Mail klein geschrieben, ohne Mandant, nur einmal |
| test_sso_system_admins_from_configuration | MYTHEN_SYSTEM_ADMINS werden Systemadmins; Preferred-Username als Ersatz |
| test_sso_roles_still_come_from_mythen | Rollen je Mandant gelten weiter, fremde Mandanten 404 |
| test_sso_switches_off_passwords | Kein Passwort-Login, -Wechsel, -Zurücksetzen, keine Einmalpasswörter; gesperrt bleibt gesperrt |
| test_sso_keeps_csrf_protection | Änderungen weiterhin nur mit Header X-Mythen |
| test_sso_only_inside_databricks | SSO-Modus startet nur in einer Databricks App |
| test_local_mode_ignores_proxy_headers | Auf agadi.ch nützen gefälschte Databricks-Header nichts |
| test_import_sqlite_into_fresh_installation | Umzug: SQLite-Sicherung hochladen, Konten auf E-Mail umbenennen, alles da, neue IDs frei, zweites Mal 409 |
| test_import_sqlite_rejects_bad_input | Unbekannte/doppelte Zuordnung, keine SQLite-Datei, fremde Datei, nur Systemadmins |
| test_import_sqlite_cli_with_force | Kommandozeile `import-sqlite`, ohne `--force` nur in unberührte Installation |
| test_pg_translate_and_row, test_pg_schema_name_is_checked, test_pg_password_sources | Postgres-Hülle: Platzhalter, Zeilen, Schemaname, Lakebase-Token |

Ausserdem neu dokumentiert: test_project_phases_and_procurement_start, test_project_phase_end_before_start_is_rejected
(Projektphasen, 14.12.), test_oversized_login_fields_rejected, test_sample_roundtrips_through_excel.

## Browser (`e2e/run.mjs`)

| ID | Ablauf |
|---|---|
| E2E-01 | Anmeldung mit Fehlversuch, Einmalpasswort, Passwortwechsel |
| E2E-02 | Alle 50 Seiten laden ohne JavaScript-Fehler |
| E2E-03 | Dashboard mit Kennzahlen und Domains |
| E2E-04 | Anlegen, Bearbeiten, Löschen in allen generischen Bereichen (Domains, Ziele, Prozesse, Organisationen, Plattformen, Datenobjekte, Technologie-Kategorien) |
| E2E-05 | Pflichtfelder bei Schnittstellen |
| E2E-06 | Steckbrief: Zusatzangaben, Bemerkung, Kommentar, bleibt nach Neuladen |
| E2E-07 | Inventar-Suche |
| E2E-08 | Segment einer Domain zuordnen |
| E2E-09 | Portfolio nach Domain färben |
| E2E-10 | Excel exportieren, prüfen, übernehmen; Kommentare bleiben |
| E2E-11 | Verlauf wiederherstellen |
| E2E-12 | Benutzer (Leser) anlegen, Einmalpasswort, Systemadmin in der Liste |
| E2E-13 | Leser: Nur-Lese-Ansicht, Speichern wird vom Server abgelehnt |
| E2E-14 | Mandant anlegen und wechseln |
| E2E-15 | Abmelden |
| E2E-16 | Prozesslandkarte mit 3 Ebenen und Capabilities (alle Ebenen aufgeklappt) |
| E2E-17 | Capability in der Prozess-Capability-Matrix zuordnen, bleibt nach Neuladen |
| E2E-18 | Prozess auf Ebene 3 kann keine Unterprozesse haben |
| E2E-19 | Prozesse separat als Excel exportieren, prüfen und übernehmen |
| E2E-20 | Prozesslandkarte je Prozess und je Ebene auf- und zuklappen, Zustand bleibt, Suche zeigt Treffer mit übergeordneten Prozessen |
| E2E-21 | 10 / 50 / 200 Prozesse: Landkarte klappt in unter 3 s auf, Matrix nach Ebene filtern, Excel-Rundlauf |
| E2E-23 | Zugriff je Mandant: Konto für alle Mandanten, Warnung bei ähnlichem Namen (Tippfehler), Zugriff ein-/ausschliessen, überall ändern, Mandant mit übernommenen Zugriffen |
| E2E-22 | Capability-Roadmap: je Capability die Systeme mit Lifecycle-Phasen (Plan, Aktiv, Phase-out, End of Life), Filter L0–L3, Teilbaum, nur mit Systemen, Ausbau und Projekte einblenden |
| E2E-24 | Kontextdiagramm im Steckbrief, Impact-Analyse mit Bezügern, Capabilities und Grafik, ein- und mehrstufig |
| E2E-25 | Angaben bestätigen, Datenqualität je Domain und Person, Pflichtfelder je Typ einstellen (bleibt nach Neuladen) |
| E2E-26 | Architekturentscheid bekommt fortlaufende Nummer (ADR-7), KI-Register zeigt Musterdaten |
| E2E-27 | Verträge & Fristen (Kalender, Kosten je Capability), Regulatorik (kritische Systeme, Lückenliste) |
| E2E-28 | Szenario anlegen, im Szenario ändern, Ist bleibt unverändert, vergleichen, übernehmen |
| E2E-29 | ArchiMate-Export herunterladen, Referenzmodell Energie ergänzen, Mandant mit Startvorlage Energie |
| E2E-30 | Zwei Fenster gleichzeitig: Änderungen werden zusammengeführt, fremde Änderungen erscheinen im anderen Fenster |
| E2E-31 | Server kurz weg (Update): Speichern wird wiederholt, nichts geht verloren |
| E2E-32 | Hinweis auf neue App-Version; Sicherung von Hand, Liste der Sicherungen |
| E2E-33 | Roter Balken «TESTUMGEBUNG» nur, wenn `/healthz` eine Umgebung meldet |
| E2E-34 | Freigabe-Knopf im Balken: Rückfrage, Freigabe gestartet mit Link; ohne Token Hinweis statt Knopf |
| E2E-35 | Verträge & Lifecycle (Kern): Zeitachse je Applikation mit Lifecycle, Vertrag, Kündigungstermin, Vertragsende, Start Beschaffung; Hinweise; Start Beschaffung im Steckbrief erfassen |
| E2E-36 | Projekte: Konzept-, Beschaffungs- und Realisierungsphase je Von/Bis erfassen («bis» vor «von» wird abgelehnt), Phasen in Tabelle, Phasen-Zeitachse und Roadmap |
