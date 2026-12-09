# Projectplan — Eon Planner

| Documentgegeven | Invulling |
| :--- | :--- |
| **Projectnaam** | Eon Planner (`eon-planner`) |
| **Auteur** | `[Jouw naam]` |
| **Opleiding** | HBO-ICT |
| **Versie** | 1.0 |
| **Datum** | `[Datum]` |
| **Repository / Hosting** | Git (branch `main`) · Firebase Hosting (Spark Plan) |

---

## 1. Aanleiding & Probleemstelling

In de dagelijkse praktijk van studenten en kenniswerkers worden persoonlijke planning en kennisbeheer vaak verspreid over meerdere losse applicaties. Een typische workflow bestaat uit een losse agenda-app (zoals Google Calendar), een losse takenlijst (zoals Google Tasks, Todoist of Things 3) en een aparte notitie-app (zoals Google Keep, Apple Notes, Notion of Obsidian).

Deze versnippering veroorzaakt drie concrete knelpunten:

1. **Slechte samenwerking tussen notities, taken en agenda:** Notities en dagelijkse aantekeningen staan los van de planning. Actiepunten die tijdens een college, vergadering of brainstorm in een notitie ontstaan, moeten handmatig worden overgetypt naar een takenlijst of agenda. Andersom is het lastig om vanuit een taak of agenda-afspraak direct context uit een bijbehorende notitie terug te vinden.
2. **Continu context-switchen:** Doordat dagtaken, tijdsloten, reflecties (dagnotities) en projectnotities in verschillende apps leven, verliest de gebruiker overzicht en tijd bij het schakelen tussen schermen en tools.
3. **Visuele drukte en abonnementen:** Bestaande "alles-in-één"-tools (zoals Notion) vereisen veel configuratie, zijn traag voor snelle dagelijkse invoer of bevatten uitgebreide databases, labels en visuele elementen die afleiden van het daadwerkelijke werk. Daarnaast rekenen veel geavanceerde plannings- en sync-tools maandelijkse abonnementskosten.

**Probleemstelling:**
Er ontbreekt een lichte, rustige en direct bruikbare applicatie waarin **notities, taken en agenda** vanaf de basis als één samenhangend geheel samenwerken, zonder de visuele ruis, configuratiedrempel en vaste kosten van bestaande oplossingen.

---

## 2. Projectdoel & Doelgroep

### Projectdoel
Het ontwerpen en realiseren van **Eon Planner**: een persoonlijke, minimalistische en *offline-first* Progressive Web App (PWA) voor desktop en mobiel waarin **taken, agenda, jaardoelen en verbonden notities** naadloos met elkaar samenwerken. De applicatie hanteert een kalm, papier-geïnspireerd ontwerp (*paper-first*), ondersteunt zowel lokale opslag als realtime cloud-synchronisatie en draait voor **€0/maand** op het gratis Firebase Spark Plan.

Daarnaast dient het project als volledig portfolio-beroepsproduct waarin de hele ontwerp- en ontwikkelcyclus — van marktanalyse en datamodel tot realisatie, iteraties, testen en reflectie — aantoonbaar wordt verantwoord.

### Doelgroep & Positionering
- **Opdrachtgever:** Eigen initiatief (portfolioproject).
- **Primaire doelgroep:** Studenten en kenniswerkers die dagelijks werken met deadlines, colleges of vergaderingen, losse actiepunten en (studie)notities. Zij hebben behoefte aan één rustige, overzichtelijke werkplek waarin dagelijkse prioriteiten, tijdsplanning en verbonden notities naadloos samenkomen — inclusief optionele uitwisseling met Markdown/Obsidian, maar zonder team-overhead, complexe configuratie of maandelijkse abonnementskosten.

---

## 3. Hoofdvraag & Deelvragen

### Hoofdvraag
> *“Hoe kan een persoonlijke plannings- en notitie-applicatie worden ontworpen en gerealiseerd waarin notities, taken en agenda naadloos met elkaar samenwerken, zonder de visuele drukte en versnippering van bestaande apps?”*

### Deelvragen
Elke deelvraag is direct gekoppeld aan de gekozen onderzoeksstrategie en -methoden (DOT-framework) en mondt uit in een of meerdere beroepsproducten voor het portfolio:

| # | Deelvraag | DOT-strategie | Onderzoeksmethode(n) | Beroepsproduct(en) |
| :--- | :--- | :--- | :--- | :--- |
| **1** | *Waarom schiet de samenwerking tussen notities, taken en agenda tekort in bestaande tools, en welke functionele kaders volgen hieruit?* | Library | Competitive analysis, Literature study | Marktanalyse, Projectplan |
| **2** | *Welke behoeften, pijnpunten en dagelijkse werkgewoonten hebben studenten en kenniswerkers rondom het combineren van notities, taken en agenda?* | Field | Interviews / Enquête, Persona's | Doelgroepanalyse |
| **3** | *Welk datamodel is nodig om taken, agendaitems, jaardoelen en notities (inclusief onderlinge links en herhalingen) consistent met elkaar te verbinden?* | Workshop | IT architecture sketching | Datamodel |
| **4** | *Hoe kan de gebruikersinterface (desktop & mobiel) rustig en overzichtelijk blijven terwijl notities, taken en agenda direct met elkaar gekoppeld zijn?* | Workshop | Prototyping | UX/UI document / Styleguide (Figma) |
| **5** | *In hoeverre werkt de geïntegreerde workflow in de praktijk gebruiksvriendelijk voor gebruikers?* | Lab | Usability Testing | Testplan & Testrapport, Reflectieverslag |

---

## 4. Scope & MoSCoW-prioritering

Om de applicatie doelgericht te houden en *feature creep* te voorkomen, is vooraf scherp afgebakend wat wél en wat bewust níet wordt gebouwd (*Intentional Simplicity*).

### Must have (Kernfunctionaliteit)
- **Vijf overzichtelijke hoofddomeinen:** `Tasks` (Day | Week), `Calendar` (Day | Week | Month), `Year`, `Notes` en `Settings`.
- **Prioriteitstaken & Rollover:** Dagelijkse to-do-lijst die van boven naar beneden wordt afgewerkt met drag-and-drop herordening en een compacte rollover-balk om onafgemaakte taken van eerdere dagen over te zetten naar vandaag.
- **Agenda & Herhalende items:** Dag-, week- en maandweergave voor tijdgebonden afspraken en heledags-events (*all-day*), met ondersteuning voor herhalingen (`daily`, `weekdays`, `weekly`, `monthly`, `yearly` + optionele einddatum), per-dag afvinken (`completedDates`) en individuele dagen overslaan (`excludedDates`).
- **Dagnotities (Daily Notes):** Direct onder de dagtaken een randloos, automatisch opslaand notitieveld dat gekoppeld is aan de betreffende datum (`YYYY-MM-DD`).
- **Verbonden Notities (TipTap) & Tweerichtingskoppeling:**
  - Rich-text/Markdown-notities met `@`-mentions (autocomplete), klikbare notitielinks in zowel notities als taak-/agendabeschrijvingen, en automatische *"Linked from"* backlinks.
  - Tweerichtingskoppeling tussen checklist-items binnen een notitie en daadwerkelijke taken (`sourceNoteId`), zodat afvinken en status op beide plekken synchroon blijven.
- **Uitwisselbare opslag & Offline-first Sync:** `StorageProvider`-abstractie met ondersteuning voor `LocalStorageProvider` (lokaal zonder account) en `FirebaseStorageProvider` (Google Sign-In + Cloud Firestore met offline persistentie).
- **Dataportabiliteit:** Volledige JSON-export en -import (`schemaVersion: 1`) met keuze uit *Merge* of *Replace* na voorafgaande validatie.
- **Rustig, toegankelijk thema & PWA:** Light / Dark / System thema met warme papierkleuren, terracotta-accent en WCAG-gecontroleerd contrast; installeerbaar als responsieve PWA op desktop en mobiel.

### Should have (Verrijkende functionaliteit)
- **Geneste mappen in Notities:** Hiërarchische mappenstructuur (`noteFolders`), aanmaken/hernoemen/veilig verwijderen en verplaatsen vanuit zowel de lijst als de editor.
- **Responsieve werkruimte-ergonomie:** Desktop split-pane weergave (lijst + editor naast elkaar), mobiele ondersteuning met een uniforme zwevende *editing pill* onderaan, en een snel toetsenbord-gestuurd `CommandPalette`.
- **Markdown-tabellen in notities:** Interactieve tabel-invoeging en bewerking (rijen/kolommen toevoegen, verslepen en contextmenu's op desktop en mobiel).
- **Kennisgraaf (Notes Graph View):** Interactieve `d3-force` visualisatie op HTML5 Canvas die alle onderlinge relaties tussen losse notities en Daily Notes zichtbaar maakt, inclusief zoeken, filteren en zoomen.
- **Obsidian Vault Import & Export:** Importeren van mappen, `.md`-bestanden of `.zip`-archieven en exporteren naar een volledige `.zip`-vault, met verliesvrije omzetting tussen `[[wikilinks]]` en `@mentions`, herkenning van `YYYY-MM-DD.md` als Daily Notes, negeren van `.obsidian/` en `.trash/`, en behoud van YAML-frontmatter (`frontmatter`).
- **Ambient Year Focus:** Subtiele toegang tot de jaardoelen vanuit de navigatie/zijbalk zonder de dagelijkse focus te verstoren.

### Could have (Optioneel bij overgebleven tijd)
- Geautomatiseerde unit- en End-to-End-tests (bijv. Vitest / Playwright) bovenop de handmatige testcases.
- Extra statistieken of weekoverzichten voor voltooide taken.
- Uitgebreidere thema- of typografievoorkeuren in `Settings`.

### Won't have (Bewuste uitsluitingen — *Intentional Simplicity*)
- **Geen Google Calendar OAuth-synchronisatie:** De app blijft volledig zelfstandig om complexe API-koppelingen, afhankelijkheden en privacy-risico's te vermijden.
- **Geen pushnotificaties:** De gebruiker wordt niet opgejaagd; de planner is een rustig hulpmiddel dat je bewust opent.
- **Geen labels, tags of kleurcategorieën op taken:** Voorkomt micro-management en visuele drukte in de taken- en agendaweergaven.
- **Geen aparte Inbox / Someday-lijsten:** De focus blijft op concrete dagen en jaarintenties.
- **Geen checkboxes op Jaardoelen (`YearPlan`):** Jaardoelen zijn bewust bedoeld als richtinggevende thema's en focuspunten, niet als nog een afvinklijst.
- **Geen betaalde clouddiensten of eigen backendserver:** Hosting en opslag moeten volledig binnen het gratis Firebase Spark Plan blijven.

---

## 5. Onderzoeksmethodiek & Aanpak

Het project wordt uitgevoerd volgens een combinatie van het **DOT-framework (ICT Research Methods)** voor onderbouwing en verantwoording, en een **iteratieve/Agile ontwikkelaanpak** voor de bouw.

### DOT-framework & Onderzoeksmethoden
Het DOT-framework verbindt onderzoeksstrategieën (*Library, Field, Workshop, Lab*) aan concrete methoden per fase:

| Fase | DOT-strategie | Toegepaste methoden | Doel |
| :--- | :--- | :--- | :--- |
| **Analyse** | Library & Field | *Competitive analysis*, *Literature study* (Marktanalyse); *Interviews / Enquête*, *Persona's* (Doelgroepanalyse) | Inzicht krijgen in waar bestaande tools falen op de driehoek Notes–Tasks–Calendar en welke behoeften, pijnpunten en gewoonten studenten en kenniswerkers ervaren. |
| **Ontwerp** | Workshop | *IT architecture sketching* (Datamodel), *Prototyping* (UX/UI document / Styleguide in Figma) | Ontwerpen van een consistent datamodel, een uitwisselbare opslagarchitectuur en rustige, toegankelijke UI-patronen voor desktop en mobiel. |
| **Realisatie** | Workshop | *Incrementeel & iteratief bouwen* (Git commits & Iteratielog) | Stapsgewijs bouwen, toetsen aan het ontwerp en direct bijsturen op UX-knelpunten tijdens de ontwikkeling. |
| **Validatie** | Lab | *Usability Testing* (met studenten en kenniswerkers) & functionele/kwaliteitscontroles (Testplan & Testrapport) | Aantonen in hoeverre de geïntegreerde workflow in de praktijk gebruiksvriendelijk en betrouwbaar werkt voor de doelgroep. |

### Iteratief & Incrementeel Ontwikkelproces
De applicatie wordt niet in één keer gebouwd, maar in **10 afgebakende bouwstappen** (zoals vastgelegd in `PLAN.md`), gevolgd door gerichte UX- en polish-iteraties. Elke stap volgt een vaste cyclus:
1. Functionaliteit implementeren binnen één duidelijke stap.
2. Technische verificatie via TypeScript-controle (`tsc --noEmit`) en productiebuild (`vite build`).
3. Vastleggen in Git met gestructureerde *Conventional Commits* (`feat`, `fix`, `refactor`, `polish`).
4. Evalueren vanuit gebruik op zowel desktop als mobiel; ontwerpkeuzes die in de praktijk te druk of onhandig blijken worden direct bijgestuurd (en gedocumenteerd in het **Iteratielog**).

---

## 6. Technische Kaders & Architectuur (Hoofdlijnen)

Om zowel snelheid als onderhoudbaarheid en €0/maand exploitatiekosten te garanderen, zijn de volgende technische kaders gekozen:

- **Frontend & Styling:** React 19, TypeScript (`~5.8`), Vite 6 en Tailwind CSS 4. Geconfigureerd als Progressive Web App via `vite-plugin-pwa` (Workbox service worker met offline caching van app-assets en lettertypen).
- **Rich-Text Editor & Visualisatie:**
  - **TipTap 3** (`@tiptap/react` met StarterKit, Link, Mention, Placeholder, Table, TaskList en een custom `LinkedTaskItemNodeView`) voor notities, `@`-mentions en de tweerichtingskoppeling tussen notitie-checkboxes en taken.
  - **`d3-force`** voor de force-directed kennisgraaf op HTML5 Canvas.
  - **`JSZip`** voor het lokaal in- en uitpakken van Obsidian Vault `.zip`-bestanden zonder tussenkomst van een server.
- **Opslagarchitectuur (`StorageProvider`):** Alle UI-componenten communiceren uitsluitend met de `StorageProvider`-interface (`src/storage/StorageProvider.ts`). Hierdoor kan zonder aanpassing aan de interface worden geschakeld tussen:
  - `LocalStorageProvider` voor direct lokaal gebruik zonder account;
  - `FirebaseStorageProvider` voor realtime synchronisatie via **Cloud Firestore** (met `persistentLocalCache` en `persistentMultipleTabManager` voor offline ondersteuning) en **Firebase Authentication** (Google Sign-In).
- **Beveiliging & Hosting (€0/maand):**
  - Strikte `firestore.rules` waarbij gebruikers alleen toegang hebben tot hun eigen documentpad (`/users/{userId}/...` met `request.auth != null && request.auth.uid == userId`), terwijl alle overige paden standaard geblokkeerd zijn.
  - Omgevingsvariabelen (`.env.local`) worden uitgesloten via `.gitignore`.
  - Statische HTTPS-hosting via **Firebase Hosting** op het gratis Spark Plan.

---

## 7. Beroepsproducten (Portfolio-overzicht)

Dit projectplan vormt het startpunt voor een samenhangende set van acht portfolio-documenten plus het opgeleverde eindproduct:

| # | Beroepsproduct | Korte inhoud & rol in portfolio |
| :--- | :--- | :--- |
| **1** | **Projectplan** *(dit document)* | Aanleiding, doel, hoofdvraag & deelvragen, MoSCoW-scope, DOT-aanpak, planning en risico's. |
| **2** | **Marktanalyse** | Vergelijking van bestaande apps (o.a. Google Calendar/Keep/Tasks, Notion, Obsidian, Things 3/Todoist) op integratie van notities, taken en agenda. |
| **3** | **Doelgroepanalyse** | Onderzoek naar behoeften, pijnpunten en dagelijkse werkgewoonten van studenten en kenniswerkers (interviews/enquête en persona's). |
| **4** | **Datamodel** | Uitwerking van entiteiten (`Task`, `YearPlan`, `DailyNote`, `KeepNote`, `Preferences`, `PlannerBackup`), relaties (ERD), `schemaVersion: 1` en herhalings-/koppelingslogica. |
| **5** | **UX/UI document / Styleguide (Figma)** | Papier-geïnspireerde visuele stijl, kleur- en typografietokens (Light/Dark/System), responsieve patronen (desktop vs. mobiel) en ontwerpkeuzes. |
| **6** | **Iteratielog** | Overzicht van belangrijke ontwerp- en bouwiteraties (waaronder refactors, UX-vereenvoudigingen en teruggedraaide keuzes) onderbouwd vanuit de ontwikkelhistorie. |
| **7** | **Testplan & Testrapport** | Functionele testcases (o.a. checkbox-sync, recurrence, Obsidian/JSON round-trip, offline sync), PWA/WCAG-controles en resultaten van de Usability Testing. |
| **8** | **Reflectieverslag** | Beantwoording van deelvragen en hoofdvraag, kritische terugblik op keuzes, leerpunten en mogelijke doorontwikkeling. |
| **+**| **Werkende Applicatie (Eon Planner)** | De live/installeerbare PWA en bijbehorende broncode in Git. |

---

## 8. Planning (Week 1–10)

De doorlooptijd is opgedeeld in 10 flexibele projectweken waarin onderzoek, ontwerp, de 10 bouwstappen en portfolio-validatie elkaar logisch opvolgen:

| Week | Fase | Belangrijkste activiteiten & mijlpalen |
| :--- | :--- | :--- |
| **Week 1** | **Initiatie & Onderzoek** | Projectplan opstellen, probleemstelling & MoSCoW-scope vastleggen, **Marktanalyse** uitvoeren en **Doelgroepanalyse** (interviews/enquête & persona's) opzetten en uitvoeren. |
| **Week 2** | **Architectuur & Ontwerp** | **Datamodel** uitwerken (`Task`, `YearPlan`, `DailyNote`, `KeepNote`), `StorageProvider`-abstractie ontwerpen en basis **UX/UI Styleguide** opzetten in Figma. |
| **Week 3** | **Bouw — Basis & Vandaag** | *Stap 1 & 2:* Repo/Vite/Tailwind/Thema-setup, `LocalStorageProvider`, responsieve AppShell en Today View (prioriteitstaken, rollover, dagagenda & Daily Note). |
| **Week 4** | **Bouw — Planning & Jaardoelen** | *Stap 3 & 4:* Herstructurering naar 5 hoofddomeinen, herhalingen (`daily`/`weekdays`/`weekly`/`monthly`/`yearly`), Week/Maand-agenda en Year Plans (zonder checkboxes). |
| **Week 5** | **Bouw — Verbonden Notities** | *Stap 5:* TipTap-notitie-editor, `@`-mentions autocomplete, klikbare links in taken/agenda, `"Linked from"` backlinks en tweerichtings checkbox-naar-taak koppeling. |
| **Week 6** | **Bouw — Backup, Sync & PWA** | *Stap 6 & 7:* JSON-backup export/import (`schemaVersion: 1`), Firebase Auth + Firestore offline persistence (`FirebaseStorageProvider`), `firestore.rules`, PWA-configuratie & Hosting. |
| **Week 7** | **Bouw — Kennisbeheer & Interoperabiliteit** | *Stap 8, 9 & 10:* Geneste mappen, `d3-force` Canvas Graph View en Obsidian Vault import/export (`[[wikilinks]]` & frontmatter round-trip). |
| **Week 8** | **UX-iteraties & Polishing** | Responsieve verfijningen (desktop split-pane, mobiele editing pill, markdown-tabellen, System-thema, WCAG-contrast & ambient Year Focus) en bijwerken **Iteratielog**. |
| **Week 9** | **Testen & Validatie** | Opstellen **Testplan**, uitvoeren functionele tests, PWA/accessibility-controles en **Usability Testing** met studenten/kenniswerkers; verwerken in **Testrapport**. |
| **Week 10** | **Afronding Portfolio** | Figma UX/UI-document en alle overige documenten definitief maken, **Reflectieverslag** schrijven (beantwoording hoofd- en deelvragen) en portfolio opleveren. |

---

## 9. Risicoanalyse & Beheersmaatregelen

| Risico | Kans | Impact | Beheersmaatregel |
| :--- | :--- | :--- | :--- |
| **Scope creep / te drukke interface** (te veel functies toevoegen zoals tags of extra zijbalken) | Middel | Hoog | Strikt vasthouden aan de *Won't have*-lijst (*Intentional Simplicity*), stapsgewijs bouwen en onrustige UI-experimenten direct terugdraaien of vereenvoudigen. |
| **Dataverlies of sync-conflicten** tussen lokaal gebruik, cloud-sync en import | Laag | Hoog | Gebruik van een vaste `schemaVersion: 1` JSON-backup met pre-import validatie en keuzedialoog (*Merge* / *Replace*), en Firestore offline persistence. |
| **Overschrijden van Firebase Spark Plan limieten** (kosten of blokkades) | Laag | Middel | Alleen persoonlijke single-user opslag onder `/users/{userId}`, geen zware media-uploads in Firestore en ondersteuning voor volledig lokaal gebruik via `LocalStorageProvider`. |
| **Mobiele browser- & PWA-problemen** (kleine schermen, toetsenbord-overlap, iOS Safari-gedrag) | Hoog | Middel | Mobile-first controles per stap op echte schermen/viewports, royale klikgebieden (*hit targets*), zwevende mobiele editing pill en gerichte UX-iteraties. |
| **Onjuiste aannames over gebruikersbehoeften (bevestigingsbias)** | Middel | Middel | Vooraf een **Doelgroepanalyse** (interviews/enquête) uitvoeren onder studenten en kenniswerkers, en het eindproduct valideren via **Usability Testing** met dezelfde doelgroep. |
