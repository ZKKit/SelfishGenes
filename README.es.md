# SelfishGenes

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Français](README.fr.md) · **Español** · [Latina](README.la.md)

**Un juego de supervivencia celular para dos jugadores en un tablero de 15 × 15.**
Mueve tus células, deja que el Juego de la Vida de Conway transforme el tablero
y trata de mantener viva tu colonia mientras desaparece el acervo genético del
rival.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![SelfishGenes — posición inicial](docs/screenshot.es.png)

## Juega en local en tres pasos

Solo necesitas **[Node.js](https://nodejs.org/) 22.12 o posterior**. npm viene
incluido con Node.js. No necesitas cuentas, claves de API ni extensiones del
navegador.

1. **Instala Node.js.** Descarga la versión **LTS** actual desde
   [nodejs.org](https://nodejs.org/) y completa la instalación. Si ya tenías un
   terminal abierto, ciérralo y ábrelo de nuevo cuando termines.
2. **Abre un terminal en la carpeta del proyecto.**

   - Windows: abre la carpeta `SelfishGenes` en el Explorador de archivos, haz
     clic en la barra de direcciones, escribe `powershell` y pulsa Intro.
   - macOS: haz clic derecho sobre la carpeta en Finder y elige **Nuevo terminal
     en la carpeta** (o abre Terminal y usa `cd` para entrar en ella).
   - Linux: abre un terminal en la carpeta del proyecto.

3. **Ejecuta estos dos comandos.** `npm install` solo es necesario la primera
   vez y descarga las dependencias. `npm run dev` inicia el servidor local del
   juego.

   ```bash
   npm install
   npm run dev
   ```

Abre **http://127.0.0.1:5173** en tu navegador. Mantén el terminal abierto
mientras juegas. Pulsa **Ctrl+C** en el terminal para detener el servidor.

> **Si el comando no se reconoce:** comprueba que Node.js se haya instalado
> correctamente ejecutando `node --version` y `npm --version`. Abre un terminal
> nuevo después de instalar Node.js. El juego necesita Node.js 22.12 o posterior.

El juego de navegador se ejecuta por completo en tu ordenador. Entrenar al agente
neuronal con Python es opcional; `npm install` instala todo lo necesario para
jugar.

## Tu primera partida

1. Deja seleccionado **Humano contra Humano** y haz clic en **Empezar nueva
   partida**.
2. En tu turno, haz clic en una de **tus propias células** (un disco negro o
   blanco resaltado) y después en una casilla vacía resaltada que esté a su lado.
3. Las Negras mueven primero y luego las Blancas. Después de la jugada de las
   Blancas, ambos jugadores pulsan **Confirmar** (o **Espacio**) para ejecutar la
   actualización de Vida.
4. El juego anuncia al ganador. Puedes empezar otra partida cuando quieras.

Puedes cambiar el modo, el rival de ordenador y el ritmo en **Configuración de
la partida**. La nueva configuración se aplica al pulsar **Empezar nueva
partida**.

¿Quieres una primera partida más sencilla? Elige **Humano contra Ordenador**,
selecciona **Drift** y pulsa **Empezar nueva partida**. Drift es el rival
aleatorio. Para consultar todas las reglas y los controles de teclado, abre la
**Guía de juego** en la cabecera de la aplicación.

### Cómo transcurre una ronda

- Mueve exactamente **una** de tus células a una casilla vacía que la toque
  (horizontal, vertical o diagonalmente). No puedes pasar ni capturar.
- Después de que las Negras y las Blancas hayan movido y confirmado, todo el
  tablero se actualiza una vez, de forma simultánea, según el **Juego de la Vida
  de Conway (B3/S23)**:
  - una célula viva con 2 o 3 vecinos vivos sobrevive;
  - una casilla vacía con exactamente 3 vecinos vivos da lugar a una nueva
    célula;
  - las demás células vivas mueren.
- Toda célula viva cuenta como vecino, incluidas las **células cancerosas**
  grises.
- Tres progenitores negros crean una célula negra; tres progenitores blancos
  crean una célula blanca. Cualquier otra combinación de progenitores crea
  cáncer.

Ganas si tu colonia es la última que conserva células o si dejas al rival sin
jugada legal. Si ambos acervos genéticos siguen vivos tras la ronda 511, la
partida es tablas. La especificación completa está en
[`docs/RULES.md`](docs/RULES.md).

## Formas de jugar

| Modo | Qué hace |
| --- | --- |
| **Humano contra Humano** | Dos personas juegan en la misma pantalla. |
| **Humano contra Ordenador** | Juega con las Negras o las Blancas contra uno de los agentes integrados. |
| **Ordenador contra Ordenador** | Mira a dos agentes jugar; pausa, avanza una jugada o cambia el ritmo. |

### Jugadores de ordenador

| Agente | Nivel | Cómo juega |
| --- | --- | --- |
| **Drift** | Pan comido | Elige una jugada legal al azar. Un primer rival amable. |
| **Starter** | Fácil | Minimax de dos jugadas basado en material, movilidad y exposición al cáncer. |
| **Sage** | Buena | Búsqueda alfa-beta de cuatro jugadas con 48 candidatos en la raíz. |
| **Oracle** | Difícil | Búsqueda alfa-beta de seis jugadas con profundización iterativa y 48 candidatos en la raíz. |
| **Lineage** | Entrenada | Una pequeña red neuronal con PUCT MCTS, ejecutada localmente en el navegador. |

Los agentes artesanales no tienen puntuación Elo. Oracle busca más profundamente
que Sage y tarda más en pensar. El agente entrenado Lineage usa el modelo ONNX
de [`public/models`](public/models) y ejecuta 48 simulaciones por jugada en tu
ordenador.

## Funciones

- Juego completo de 15 × 15 con indicaciones de jugadas legales, resaltado de la
  última jugada, poblaciones y contador de rondas.
- Modos humano contra humano, humano contra ordenador y ordenador contra
  ordenador.
- **Guía de juego** integrada que cubre todas las reglas y los casos límite.
- **Reproducción y revisión del historial** con primera posición, jugada
  anterior, siguiente, última posición, deslizador de tiempo y reproducción.
- **Guarda y carga partidas** en archivos JSON desde el panel **Registro de
  jugadas**.
- **Girar tablero** cambia la vista sin modificar el estado real de la partida.
- Juego con teclado y etiquetas accesibles para lectores de pantalla.
- **Seis idiomas de interfaz:** inglés, chino simplificado, chino tradicional,
  francés, español y latín. La aplicación recuerda el idioma elegido en tu
  dispositivo.
- Diseño adaptable para ordenador, tableta y teléfono.
- Proceso opcional de entrenamiento en Python y cuaderno de Google Colab para
  crear nuevos agentes neuronales.

## Guardar, reproducir y continuar una partida

Usa los iconos del panel **Registro de jugadas** para descargar una partida como
JSON o importarla de nuevo. Un registro sin terminar continúa desde su última
posición. Un registro terminado se abre desde el principio para que puedas
reproducirlo.

La línea de tiempo permanece visible antes de la primera jugada, pero sus
controles están desactivados hasta que haya algo que reproducir. Mientras
revisas una posición anterior, el tablero es de solo lectura; usa **Volver a lo
más reciente** para continuar. Descarga una partida antes de importar otra si
quieres conservarla. Los archivos de más de 10 MB se rechazan.

## Comandos útiles

Ejecuta los comandos desde la carpeta del proyecto.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Inicia el servidor de desarrollo en http://127.0.0.1:5173. |
| `npm run build` | Comprueba los tipos y crea una compilación optimizada en `dist/`. |
| `npm run preview` | Sirve la compilación de producción en local. |
| `npm run typecheck` | Comprueba los tipos de TypeScript. |
| `npm test` | Ejecuta las pruebas unitarias de TypeScript con Vitest. |
| `npm run test:e2e` | Ejecuta las pruebas de navegador con Playwright. Debe estar instalado Google Chrome. |

Totales actuales de pruebas: **81 pruebas unitarias de TypeScript**, **78 pruebas
de Python** y **19 pruebas de navegador Playwright**. Las pruebas de navegador
inician el servidor local automáticamente. El proceso de desarrollo está en
[`CONTRIBUTING.md`](CONTRIBUTING.md).

## Documentación adicional

*Los documentos técnicos detallados siguientes están actualmente en inglés.*

- [Reglas tal como están implementadas](docs/RULES.md): la máquina de estados
  exacta y los casos límite.
- [Agentes de IA y el modelo Lineage](docs/AI_MODEL.md): arquitectura de los
  agentes, codificaciones, registros y la arena de línea de comandos.
- [Entrenar al agente neuronal](docs/TRAINING.md): entorno de Python opcional,
  autojuego, evaluación y exportación ONNX.
- [Entrenamiento en Google Colab](colab/README.md): flujo opcional con cuaderno.
- [Contribuir](CONTRIBUTING.md) y [notas de seguridad](SECURITY.md).

## Estructura del proyecto

```text
src/
  engine/        Motor de reglas de TypeScript puro
  ai/            Agentes artesanales, MCTS neuronal e integración con ONNX
  game/          Flujo de partida, registros, validación y datos de repetición
  components/    Interfaz de React y guía de juego integrada
  i18n/          Traducciones a cinco idiomas basadas en el texto inglés
public/
  models/        Modelo ONNX Lineage entrenado y metadatos
  textures/      Imágenes generadas del tablero y el marco
  ort/           Archivos de ejecución de ONNX Runtime Web
tests/e2e/       Pruebas de navegador con Playwright
training/        Motor de reglas en Python, entrenamiento y pruebas opcionales
scripts/         Arena de línea de comandos, generadores de pruebas y ayuda de Colab
docs/            Reglas, IA, entrenamiento y capturas de pantalla
colab/           Cuaderno de Google Colab, guía y instantánea inicial opcional
```

El código del navegador usa React + TypeScript + Vite. El motor de reglas no
depende del DOM ni de ningún framework. El proceso de entrenamiento opcional usa
PyTorch y exporta un modelo ONNX compatible con el navegador. Los detalles de la
codificación están en [`docs/AI_MODEL.md`](docs/AI_MODEL.md).

### Entorno opcional de Python para entrenamiento

**No** se necesita Python para compilar, probar o jugar al juego web. Para
entrenar o evaluar modelos, crea un entorno de Python 3.13 e instala los paquetes
de [`training/requirements.txt`](training/requirements.txt). La guía de
entrenamiento contiene ejemplos completos de PowerShell y Google Colab.

## Privacidad y datos

- SelfishGenes no tiene cuentas, publicidad, análisis ni telemetría.
- El juego se ejecuta por completo en tu navegador. Los datos de la partida
  permanecen en tu ordenador.
- El único almacenamiento del navegador que usa la aplicación es el
  almacenamiento local para el idioma de la interfaz.
- Descargar un registro crea un archivo JSON local. Importar un registro solo lee
  el archivo que eliges.
- El repositorio excluye los entornos locales, los paquetes instalados, la salida
  de compilación, las cachés, los resultados de pruebas y las carpetas locales
  grandes `training/runs/`. El flujo opcional de Google Colab incluye una
  instantánea compacta en `colab/SelfishGenes_Colab_bundle.zip`.

## Limitaciones conocidas

- No hay multijugador en línea ni guardado automático en la nube. Usa Descargar e
  Importar para trasladar un registro entre dispositivos.
- La revisión del historial es de solo lectura: no rebobina ni crea ramas en la
  partida en curso.
- El entrenamiento es opcional y consume mucho CPU. El juego de navegador no
  necesita Python.

## Licencia

SelfishGenes se distribuye bajo la [licencia MIT](LICENSE).

Copyright © 2026 SelfishGenes contributors. Las dependencias de terceros conservan
sus propias licencias; consulta `package.json`, `package-lock.json` y los archivos
de licencia de los paquetes instalados.
