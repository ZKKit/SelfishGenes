# SelfishGenes

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Français](README.fr.md) · [Español](README.es.md) · **Latina**

**Ludus cellularum bini lusorum in tabula 15 × 15.**
Cellulas tuas move, permitte ut Ludus Vitae Conwayanus tabulam transformet, et
coloniam tuam vivam serva dum lacus genorum adversarii evanescit.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![SelfishGenes — positio initialis](docs/screenshot.la.png)

## Tribus gradibus lude in computatro tuo

Tantum **[Node.js](https://nodejs.org/) 22.12 aut recentius** tibi opus est. npm
cum Node.js venit. Nulla ratio, clavis API, aut extensio navigatri necessaria
est.

1. **Node.js installe.** Versionem **LTS** hodiernam ex
   [nodejs.org](https://nodejs.org/) sume et institutionem perficio. Si terminale
   iam apertum erat, post institutionem claude et novum aperi.
2. **Terminale in fasciculo operis aperi.**

   - Windows: fasciculum `SelfishGenes` in Exploratore Fasciculorum aperi, in
     linea tituli pulsa, `powershell` scribe, et Enter preme.
   - macOS: in Finder fasciculo dextro click fac et **Terminale Novum in
     Fasciculo** elige (aut Terminal aperi et `cd` in fasciculum adhibe).
   - Linux: terminale in fasciculo operis aperi.

3. **Duo iussus exsequere.** `npm install` semel tantum opus est et dependentias
   demittit. `npm run dev` servitorem localem ludi incipit.

   ```bash
   npm install
   npm run dev
   ```

Navigatrum **http://127.0.0.1:5173** aperi. Terminale dum ludis apertum serva.
In terminale **Ctrl+C** preme ut servitorem desinas.

> **Si iussus non agnoscitur:** `node --version` et `npm --version` exsequere ut
> confirmes Node.js recte installatum esse. Post institutionem Node.js novum
> terminale aperi. Ludus Node.js 22.12 aut recentiore eget.

Ludus in navigatro totus in computatro tuo currit. Exercitatio agentis neuralis
in Python facultativa est; omnia ad ludendum necessaria per `npm install`
imponuntur.

## Primus ludus tuus

1. **Homo contra Hominem** electum relinque et **Novum ludum incipe** preme.
2. Cum tuae vices sunt, **unam cellularum tuarum** preme (discum nigrum aut album
   illustratum), deinde cellulam vacuam illustratam eam tangentem.
3. Nigri primi movent, dein Albi. Post motum Alborum, ambo lusores **Confirma**
   premant (aut Spatium), ut Renovatio Vitae fiat.
4. Ludus victorem nuntiat. Novum ludum quovis tempore incipe.

Modum, adversarium computatralem et tempus in **Compositio ludi** mutare potes.
Nova praecepta tunc valent cum **Novum ludum incipe** presseris.

Faciliorem primum ludum cupis? **Homo contra Computatrum** elige, **Drift**
selige, et **Novum ludum incipe** preme. Drift adversarius fortuitus est.
Regulas omnes et claves in **Liber regularum** in capite applicationis aperi.

### Quomodo unus circuitus procedit

- Unam exacte cellulam tuam in cellam vacuam eam tangentem move (horizontale,
  verticale, aut diagonaliter). Omittere aut capere non licet.
- Postquam Nigri et Albi moverunt et confirmaverunt, tota tabula semel simul
  **Ludo Vitae Conwayano (B3/S23)** renovatur:
  - cellula viva cum 2 vel 3 vicinis vivis superest;
  - cellula vacua cum exacte 3 vicinis vivis in novam cellulam nascitur;
  - ceterae omnes cellulae vivae moriuntur.
- Omnis cellula viva pro vicino numeratur, etiam **cellulae cancrosae** griseae.
- Tres parentes nigri cellulam nigram pariunt; tres parentes albi cellulam albam
  pariunt. Quaeque alia combinatio parentum cancrum parit.

Vincis si colonia tua ultima est quae cellulas habet, aut si adversarium sine
motu licito relinquis. Si post circuitum 511 ambo lacus genorum vivunt, ludus
par est. Plena descriptio in [`docs/RULES.md`](docs/RULES.md) est.

## Modi ludendi

| Modus | Quid agit |
| --- | --- |
| **Homo contra Hominem** | Duo homines in eadem tabula ludunt. |
| **Homo contra Computatrum** | Nigris aut Albis contra unum ex lusoribus insitis lude. |
| **Computatrum contra Computatrum** | Duos lusores computatrales specta; suspende, unum motum promove, aut tempus muta. |

### Lusores computatrales

| Lusor | Gradus | Quomodo ludit |
| --- | --- | --- |
| **Drift** | Facillimum | Motum licitum fortuito eligit. Primus adversarius facilis. |
| **Starter** | Facile | Minimax duorum motuum: materia, mobilitas, periculum cancri. |
| **Sage** | Elegans | Inquisitio alpha-beta quattuor motuum cum 48 candidatis in radice. |
| **Oracle** | Difficile | Inquisitio alpha-beta sex motuum gradatim altior cum 48 candidatis in radice. |
| **Lineage** | Docta | Parvum rete neurale cum PUCT MCTS, in navigatro localiter currit. |

Lusores manu facti Elo puncta non habent. Oracle altius quam Sage inquirit et
diutius cogitat. Doctus Lineage exemplari ONNX in
[`public/models`](public/models) utitur et 48 simulationes pro singulo motu in
computatro tuo agit.

## Facultates

- Ludus integer 15 × 15 cum indicationibus motuum licitorum, luce ultimi motus,
  numeris cellularum et computo circuitus.
- Modi homo contra hominem, homo contra computatrum, computatrum contra
  computatrum.
- **Liber regularum** in ludo, omnes regulas et casus extremos explicans.
- **Repetitio et recognitio historiae** cum prima positione, motu priore,
  sequente, recentissima, moderatore temporis et petitione repetitionis.
- **Ludos serve et lege** ut fasciculos JSON per tabellam **Index motuum**.
- **Tabulam converte** visum mutat, statu ludi non mutato.
- Clavibus ludere potes; notae pro lectoribus schermi erogantur.
- **Sex linguae interfaciei:** Anglice, Sinice simplice, Sinice traditionali,
  Gallice, Hispanice, et Latine. Electio linguae in instrumento tuo servatur.
- Dispositio accommodata computatro, tabulae electronicae, telephono.
- Ratio exercitationis Python facultativa et liber Google Colab ad novos lusores
  neurales creandos.

## Serva, repete, et perge ludere

Iconibus in tabella **Index motuum** utere ut ludum in JSON demittas aut alium
invehas. Index imperfectus a recentissima positione pergit. Index confectus ab
initio aperitur ut ludere possis.

Ordo temporis ante primum motum iam videtur, sed instrumenta eius clausa manent
dum nihil est quod repeti possit. Dum priorem positionem recognoscis, tabula
legi tantum potest; **Ad recentissimum redi** preme ut pergas. Ludum primum
demitte si eum servare vis antequam alium invehas. Fasciculi plus quam 10 MB
recusantur.

## Iussa utilia

Iussa in fasciculo operis exsequere.

| Iussus | Quid agit |
| --- | --- |
| `npm run dev` | Servitorem progressus ad http://127.0.0.1:5173 incipit. |
| `npm run build` | Typos examinat et formam optimam in `dist/` creat. |
| `npm run preview` | Formam productionis localiter offert. |
| `npm run typecheck` | Typos TypeScript examinat. |
| `npm test` | Examina unitaria TypeScript per Vitest exsequitur. |
| `npm run test:e2e` | Examina navigatri Playwright exsequitur. Google Chrome installatum sit oportet. |

Summa hodierna: **81 examina unitaria TypeScript**, **78 examina Python**, et
**19 examina navigatri Playwright**. Examina navigatri servitorem localem sponte
incipiunt. Rationem progressionis in [`CONTRIBUTING.md`](CONTRIBUTING.md) vide.

## Documenta plura

*Documenta subtilia infra nunc Anglice scripta sunt.*

- [Regulae ut institutae sunt](docs/RULES.md) — machina status exacta et casus
  extremi.
- [Lusores AI et exemplar Lineage](docs/AI_MODEL.md) — architectura lusorum,
  codificatio, indices, et arena in linea iussuum.
- [Exercitatio agentis neuralis](docs/TRAINING.md) — ratio Python facultativa,
  ludus sui, aestimatio, et exportatio ONNX.
- [Exercitatio in Google Colab](colab/README.md) — ratio liber facultativa.
- [Ad contribuendum](CONTRIBUTING.md) et [notae securitatis](SECURITY.md).

## Forma operis

```text
src/
  engine/        Machina regularum TypeScript pura
  ai/            Lusores manu facti, MCTS neurale, conexio ONNX
  game/          Cursus ludi, indices, probatio, data repetitionis
  components/    Interfacies React et liber regularum insitus
  i18n/          Quinque linguae transpositae, textu Anglico fundatae
public/
  models/        Exemplar ONNX Lineage doctum et metadata
  textures/      Imagines tabulae et marginis generate
  ort/           Fasciculi executionis ONNX Runtime Web
tests/e2e/       Examina navigatri Playwright
training/        Machina regularum Python, exercitatio et examina facultativa
scripts/         Arena in linea iussuum, creatores probationum, auxilium Colab
docs/            Regulae, AI, exercitatio, et picturae schermi
colab/           Liber Google Colab, dux, et exemplar primum facultativum
```

Codex navigatri React + TypeScript + Vite utitur. Machina regularum a DOM et a
formis pendentibus libera est. Ratio exercitationis facultativa PyTorch utitur
et exemplar ONNX navigatro aptum exportat. Singula codificationis in
[`docs/AI_MODEL.md`](docs/AI_MODEL.md) vide.

### Ratio Python facultativa ad exercitationem

Python ad ludum interretialem aedificandum, probandum, aut ludendum **non**
necessarius est. Ad exemplaria exercenda aut aestimanda, rationem Python 3.13
crea et fasciculos ex [`training/requirements.txt`](training/requirements.txt)
installa. Dux exercitationis exempla plena PowerShell et Google Colab continet.

## Privatum et notitiae

- SelfishGenes rationes, praeconia, statisticas, aut telemetriam non habet.
- Ludus totus in navigatro tuo currit. Data ludi in computatro tuo manent.
- Solum spatium navigatri adhibitum est memoria localis pro lingua interfaciei.
- Indicem demittere fasciculum JSON localem creat. Indicem invehere solum
  fasciculum quem eligis legit.
- Repositorium rationes locales, fasciculos installatos, fructus aedificationis,
  thesauros, fructus probationum, et magnos fasciculos locales `training/runs/`
  excludit. Ratio Google Colab facultativa exemplar compactum in
  `colab/SelfishGenes_Colab_bundle.zip` continet.

## Fines noti

- Ludus interretialis multiplicium lusorum aut servantia nubis automatice non
  datur. Utere Demittere/Invehere ut indicem inter instrumenta transferas.
- Recognitio historiae legi tantum potest: ludum currentem retro non ducit neque
  ramos creat.
- Exercitatio facultativa est et processorem multum occupat. Ludus in navigatro
  Python non eget.

## Licentia

SelfishGenes sub [Licentia MIT](LICENSE) publicatur.

Copyright © 2026 SelfishGenes contributors. Dependentiae externae licentias suas
retinent; `package.json`, `package-lock.json`, et fasciculos licentiae in
fasciculis installatis vide.
