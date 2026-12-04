# Opel Astra J Sports Tourer — 3D Open-Deur Studio

Een interactieve 3D-studio in de browser van een zwarte **Opel Astra J Sports Tourer (stationwagen)** met zilveren/chromen accenten, zichtbaar 3D-interieur, Nederlands kenteken (`MAXIMUS`) en een pulserende lopende glow op geopende deuren en kleppen.

---

## Waarvoor is dit gemaakt?

Deze applicatie is bedoeld om **strakke 3D-animaties, video-loops en losse 3D-iconen** te genereren voor **open-deur modals en statusmeldingen** — bijvoorbeeld in:

- Een eigen **auto-dashboard / Android head-unit / Raspberry Pi-scherm**
- **UI-modals en waarschuwingspop-ups** (*"Linksvoor deur open"*, *"Achterbak open"*, *"Motorkap open"*, enz.)
- **Home Assistant / smart-car dashboards** of mobiele apps
- **Video-overlays** (transparante WebM met alfakanaal of Chroma Green)

Door de naadloze **360°-draailoop** en de **pulserende rode glow** rondom uitsluitend het geopende paneel zie je in één oogopslag welke deur of klep openstaat, terwijl de rest van de auto strak zwart blijft.

---

## Wat zit erin & wat doet het?

### 1. Realistisch 3D-model (Opel Astra J Sports Tourer)
- Zwarte metallic stationwagen-carrosserie met zilveren/chromen accenten (raamlijsten, dakrails, grille-vleugel, mistlamp-boomerangs, achterbumperstrip en 10-spaaks velgen).
- **3D Chrome Opel Blitz-emblemen** voor en achter en tweedelige 3D-achterlichten.
- **Nederlands kenteken** (standaard `MAXIMUS`) voor én achter, live aanpasbaar.
- **Transparant getinte ruiten** met zichtbaar 3D-interieur (dashboard, tellers, middenconsole, stuur, voorstoelen, achterbank en bagageruimte) en motorruimte onder de motorkap.

### 2. Alle 6 open-deur statussen (voor modals)
Elke klep en deur opent afzonderlijk (of gecombineerd) met een rustige, pulserende lopende glow langs de randen:

| Status | Onderdeel | Export-slug |
| --- | --- | --- |
| **Achterbak** | Achterklep omhoog met gasveren | `achterbak-open` |
| **Motorkap** | Motorkap open met motorruimte zichtbaar | `motorkap-open` |
| **Linksvoor** | Bestuurdersdeur open | `deur-linksvoor` |
| **Rechtsvoor** | Passagiersdeur voor open | `deur-rechtsvoor` |
| **Linksachter** | Achterdeur links open | `deur-linksachter` |
| **Rechtsachter** | Achterdeur rechts open | `deur-rechtsachter` |

### 3. Naadloze 360° video- & PNG-export
- **Resoluties:**
  - `4K UHD` (`3840×2160`)
  - `1080p HD` (`1920×1080`)
  - `1:1 HD` (`1080×1080` — ideaal voor vierkante modals en iconen)
- **Loop-duur & framerate:** `8s`, `12s`, `16s` (standaard) of `24s` op `30 fps` of `60 fps`. Elke opname draait exact 360° zodat de video naadloos in een loop afspeelt.
- **Achtergronden:**
  - **Transparant** — exporteert als WebM (VP9) met echt alfakanaal voor directe overlays en transparante modals.
  - **Chroma Green (`#00FF00`)** — handig als je de video nabewerkt in elke willekeurige video-editor.
  - **Puur Zwart (`#000000`)** — voor OLED/donkere schermen.
  - **Donker Studio** — showroom-look met subtiele vloerschaduw.
- **Batch-export:** Met **Exporteer alle 6 video's** neemt de app automatisch alle 6 open-deur-statussen één voor één op.
- **PNG snapshot:** Maakt direct een scherpe stilstaande afbeelding (inclusief transparante achtergrond indien geselecteerd).

---

## Hoe werkt de bediening?

Onderaan het scherm staat het **bedieningsdock** met drie tabbladen (druk op **`H`** om het dock in of uit te klappen voor volledig beeld):

1. **Deuren & Glow**
   - Klik op een deur/klep om deze te openen of sluiten.
   - Zet **1 deur tegelijk** om naar **Combineren: aan** als je meerdere deuren tegelijk wilt openen.
   - Kies de **lopende glow-kleur** (standaard *Rood*, daarnaast *Amber*, *Cyaan*, *Wit* of *Groen*).
2. **4K / 1080p Video**
   - Kies resolutie, loop-duur (`8s`–`24s`), framerate (`30p`/`60p`) en achtergrond.
   - Klik op **Exporteer huidige** voor de huidige deurstatus, **Exporteer alle 6 video's** voor de complete set, of **PNG snapshot** voor een los beeld.
   - *Tip:* Blijf tijdens het opnemen op het browsertabblad zodat alle frames vloeiend worden vastgelegd.
3. **Camera & Kenteken**
   - Kies een vast standpunt (*Hero 3/4*, *Hoog 3D-icoon*, *Laag showroom*, *Achterkant 3/4*) of sleep met de muis en scroll om vrij te draaien en in te zoomen.
   - Pas de tekst van het **NL-kenteken** aan (standaard `MAXIMUS`).
   - Gebruik de knop rechtsboven om de **360° Loop** op elk moment te pauzeren of hervatten.

---

## Lokaal draaien op je pc

### Vereisten
- **Node.js** (versie 18 of hoger, bij voorkeur v20 LTS) — te downloaden via [nodejs.org](https://nodejs.org/)
- **npm** (wordt automatisch meegeïnstalleerd met Node.js)
- Een moderne browser met WebGL2-ondersteuning (**Google Chrome** of **Microsoft Edge** aanbevolen voor 4K WebM VP9-export met transparantie)

### Installatie & starten

1. Open een terminal (PowerShell, Command Prompt of Terminal) in de projectmap.
2. Installeer alle benodigde pakketten:
   ```bash
   npm install
   ```
3. Start de ontwikkelserver:
   ```bash
   npm run dev
   ```
4. Open je browser en ga naar:
   ```
   http://localhost:3000
   ```

> **Let op:** Deze applicatie draait volledig lokaal in je browser met Three.js en WebGL. Er zijn geen API-keys of externe servers nodig om het 3D-model te gebruiken of video's te exporteren.

### Overige commando's

| Commando | Beschrijving |
| --- | --- |
| `npm run dev` | Start de lokale dev-server op poort `3000` |
| `npm run build` | Bouwt een geoptimaliseerde productie-versie in `dist/` |
| `npm run preview` | Start een lokale preview van de gebouwde `dist/`-versie |
| `npm run lint` | Controleert TypeScript-types zonder te bouwen (`tsc --noEmit`) |

---

## Tips voor gebruik in open-deur modals

- **Direct transparante loop op web/Android:** Kies bij achtergrond voor **Transparant** en exporteer als `.webm` (VP9 met alpha). Deze kun je direct afspelen in een HTML `<video autoplay loop muted playsinline>`-element bovenop elke modal.
- **Vierkant icoon-formaat:** Kies resolutie **1:1 HD (1080×1080)** en camerastandpunt **Hoog 3D-icoon** voor een compacte, gecentreerde weergave die mooi in kleine pop-ups past.
- **Omzetten naar MP4 / GIF / HEVC:** Als je doelplatform geen transparante WebM ondersteunt, exporteer dan met **Chroma Green** of **Puur Zwart** (voor screen/lighten blend mode) of converteer de transparante WebM met FFmpeg.

---

## Projectstructuur

```text
├── index.html                      # HTML-startpunt en paginatitel
├── package.json                    # Scripts en dependencies (React, Vite, Three.js, Tailwind)
└── src/
    ├── App.tsx                     # Hoofdinterface en inklapbaar bedieningsdock
    ├── index.css                   # Globale styling (Tailwind CSS)
    └── three/
        ├── AstraViewport.tsx       # WebGL-renderer, studiolicht, 360°-loop & 4K/1080p video-export
        ├── astraSurface.ts         # Wiskundige 3D-carrosserievorm & wielkasten
        ├── astraBodyTextures.ts    # Procedurele lak-, chroom-, ruit- en koplamptextures
        ├── buildAstraStation.ts    # Opbouw van auto, 6 bewegende delen, achterlichten, logo's & interieur
        ├── glowShader.ts           # Pulserende lopende glow-shader voor geopende deuren
        ├── licensePlateTexture.ts  # Generator voor het NL-kenteken (MAXIMUS) en vloerschaduw
        └── carTypes.ts             # Presets voor deuren, glow-kleuren, resoluties & achtergronden
```
