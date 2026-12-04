# Opel Astra J Sports Tourer — Custom 3D Open-Deur Studio (QF001 / K706 Android Headunit)

Dit project heb ik **compleet custom made** gebouwd voor mijn eigen zwarte **Opel Astra J Sports Tourer (stationwagen)** met kenteken **`MAXIMUS`**.

De tool draait direct in de browser en is gemaakt om mijn eigen 3D-animaties, naadloze 360°-loops en transparante iconen te renderen voor de **open-deur status modals van mijn QF001 / K706 Android Headunit**.

---

## Waarom ik dit heb gemaakt

Standaard tonen Android head-units (zoals de **QF001 / K706**) vaak generieke, simpele 2D-autootjes zodra er via CAN-bus een deur, achterklep of motorkap opengaat. Ik wilde mijn eigen auto — een zwarte Astra J Sports Tourer met zilveren accenten en mijn eigen NL-kenteken — strak in 3D op het scherm hebben in de status modals.

Daarom heb ik deze 3D-studio helemaal zelf op maat opgebouwd, zodat ik voor elke open-deur status direct een vloeiende **360° loop-video** (4K of 1080p) of **transparante PNG** kan exporteren en verwerken in de status modals van de head-unit.

---

## Wat het doet

### 1. Custom 3D-model van mijn eigen Astra J Sports Tourer
- **Carrosserie & afwerking:** Zwart metallic stationwagen-model met chroom/zilveren raamlijsten, dakrails, voorgrille, mistlamp-accenten, achterbumperstrip en 10-spaaks velgen.
- **Details:** 3D-chroom Opel Blitz-emblemen voor en achter, tweedelige 3D-achterlichten en een aanpasbaar Nederlands kenteken (`MAXIMUS`) op zowel de voor- als achterkant.
- **Zichtbaar interieur:** Getinte transparante ruiten met daarachter het volledige 3D-interieur (dashboard, tellerbak, middenconsole, stuur, stoelen, achterbank en bagageruimte) en een motorruimte onder de motorkap.

### 2. Alle 6 open-deur statussen voor de QF001 / K706 modals
Elke deur of klep kan los (of gecombineerd) opengezet worden. Alleen het geopende paneel krijgt een rustige, pulserende rode glow die rondom de rand loopt, terwijl de rest van de auto strak zwart blijft:

| Modal-status | Onderdeel | Bestandsnaam (slug) |
| --- | --- | --- |
| **Achterbak open** | Achterklep omhoog met gasveren | `achterbak-open` |
| **Motorkap open** | Motorkap omhoog met zichtbare motorruimte | `motorkap-open` |
| **Linksvoor deur** | Bestuurdersdeur open | `deur-linksvoor` |
| **Rechtsvoor deur** | Passagiersdeur voor open | `deur-rechtsvoor` |
| **Linksachter deur** | Achterdeur links open | `deur-linksachter` |
| **Rechtsachter deur** | Achterdeur rechts open | `deur-rechtsachter` |

### 3. Direct exporteren als 4K / 1080p 360° video of PNG
- **Resoluties:** `4K UHD (3840×2160)`, `1080p HD (1920×1080)` en `1:1 HD (1080×1080)` voor compacte vierkante modals.
- **Naadloze 360°-loop:** Kies uit `8s`, `12s`, `16s` (standaard) of `24s` op `30 fps` of `60 fps`. De draaiing sluit exact aan op het beginframe zodat de animatie zonder schok blijft loopen.
- **Achtergronden:**
  - **Transparant** — WebM (VP9) met echt alfakanaal om direct over de UI van de head-unit heen te leggen.
  - **Chroma Green (`#00FF00`)** — makkelijk uit te keyen in elke video-editor.
  - **Puur Zwart (`#000000`)** — strak voor donkere modals en schermen.
  - **Donker Studio** — showroom-look met subtiele vloerschaduw.
- **Batch-export:** Met één klik op **Exporteer alle 6 video's** worden alle 6 deur-statussen automatisch achter elkaar opgenomen.
- **PNG snapshot:** Slaat direct een los 3D-icoon op (ook met transparante achtergrond).

---

## Hoe het werkt (bediening)

Onderaan zit een inklapbaar bedieningsdock (met toets **`H`** verberg of toon je het dock):

1. **Deuren & Glow** — Kies welke deur of klep openstaat, schakel tussen *1 deur tegelijk* of *Combineren*, en kies de kleur van de lopende glow (standaard *Rood*).
2. **4K / 1080p Video** — Stel resolutie, loop-duur, framerate en achtergrond in, en exporteer de huidige status, alle 6 statussen in één keer, of een PNG-snapshot.
3. **Camera & Kenteken** — Kies een vast standpunt (*Hero 3/4*, *Hoog 3D-icoon*, *Laag showroom*, *Achterkant 3/4*) of draai/zoom zelf vrij met de muis. Hier pas je ook live de tekst op het NL-kenteken aan.

Rechtsboven kun je de automatische **360° Loop** op elk moment pauzeren of weer aanzetten.

---

## Zelf draaien op je pc

### Benodigdheden
- **Node.js** (v18 of hoger, v20 LTS aanbevolen) via [nodejs.org](https://nodejs.org/)
- **npm** (zit standaard bij Node.js)
- **Chrome** of **Edge** (aanbevolen voor soepele WebGL2-rendering en 4K WebM VP9-export met transparantie)

### Installeren & starten

1. Open een terminal in de map van dit project.
2. Installeer de dependencies:
   ```bash
   npm install
   ```
3. Start de lokale dev-server:
   ```bash
   npm run dev
   ```
4. Open in je browser:
   ```text
   http://localhost:3000
   ```

Alles draait 100% lokaal in de browser (Three.js + WebGL2) — er zijn geen externe servers of API-keys nodig.

### Handige scripts

| Commando | Wat het doet |
| --- | --- |
| `npm run dev` | Start de lokale studio op `http://localhost:3000` |
| `npm run build` | Bouwt de geoptimaliseerde productiebuild in `dist/` |
| `npm run preview` | Bekijkt de gebouwde versie lokaal |
| `npm run lint` | Controleert alle TypeScript-types (`tsc --noEmit`) |

---

## Tips voor de QF001 / K706 Headunit modals

- **Transparante overlay / iconen:** Gebruik achtergrond **Transparant** en resolutie **1:1 HD (1080×1080)** of **1080p** met camerastandpunt **Hoog 3D-icoon** voor compacte, goed leesbare status modals.
- **Nabewerken naar WebP / GIF / MP4:** Exporteer de 360°-loop als transparante WebM (of op Chroma Green) en zet hem eventueel via FFmpeg of je video-editor om naar het gewenste formaat (bijv. geanimeerde WebP, PNG-sequence of MP4) voor de QF001 / K706 modal-assets.
- **Vloeiende opname:** Blijf tijdens het exporteren op het browsertabblad zodat de browser de framerate niet afknijpt.

---

## Projectstructuur

```text
├── index.html                      # Startpunt en paginatitel
├── package.json                    # Scripts & dependencies (React, Vite, Three.js, Tailwind)
└── src/
    ├── App.tsx                     # UI, tabbladen en inklapbaar bedieningsdock
    ├── index.css                   # Globale styling (Tailwind CSS)
    └── three/
        ├── AstraViewport.tsx       # WebGL-renderer, studiolicht, 360°-loop & 4K/1080p video-export
        ├── astraSurface.ts         # Custom 3D-carrosserievorm & wielkasten van de Astra J station
        ├── astraBodyTextures.ts    # Procedurele lak-, chroom-, ruit- en koplamptextures
        ├── buildAstraStation.ts    # Opbouw van auto, 6 bewegende delen, achterlichten, logo's & interieur
        ├── glowShader.ts           # Pulserende lopende glow-shader voor geopende deuren
        ├── licensePlateTexture.ts  # NL-kentekengenerator (MAXIMUS) en vloerschaduw
        └── carTypes.ts             # Presets voor deuren, glow-kleuren, resoluties & achtergronden
```
