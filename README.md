# Feve Enkarterri

Los horarios de los trenes de FEVE entre Bilbao, Sodupe, Balmaseda y Karrantza, sobre un mapa en 3D donde ves por dónde va cada tren.

**[Abrir la web](https://jonanderai.github.io/feve-enkarterri/)**

![Un C4 llegando a Sodupe, seguido por la cámara](docs/mapa.jpg)

Es un proyecto de hobby, hecho para consultar los horarios de forma más rápida y visual. No es oficial ni tiene relación con Renfe, Adif o la antigua FEVE. Si te juegas un viaje importante, comprueba la hora en [Renfe](https://www.renfe.com/es/es/cercanias/cercanias-bilbao/horarios).

## Qué puedes hacer

- **Ver los próximos trenes de tu estación** en cada sentido, con los minutos que faltan y a cuántas paradas están.
- **Buscar un viaje** entre dos estaciones, para hoy o para las próximas semanas.
- **Consultar la tabla completa** de cada línea, también hasta Santander.
- **Seguir un tren** en el mapa: de lado, desde arriba, desde la cabina o con cámara de cine.
- **Cambiar de mapa** entre maqueta blanca y realista, que se hace de noche a su hora.

| Móvil | Modo realista, de noche |
| --- | --- |
| <img src="docs/movil.jpg" width="230" alt="Próximos trenes en Sodupe, en el móvil"> | <img src="docs/noche.jpg" width="560" alt="Sodupe de noche en el modo realista"> |

## Qué es real y qué no

| Real | Recreado |
| --- | --- |
| Horarios oficiales de Renfe, festivos incluidos | Posición de los trenes: se calcula con el horario, no con GPS |
| Trazado de la vía, túneles y puentes | Modelos de los trenes, basados en las series 3500 y 3600 |
| Relieve, ríos, carreteras y edificios | Ventanas, tejados, árboles, coches y viajeros |

Los retrasos no se ven. Para eso está el [visor de Renfe](https://tiempo-real.renfe.com/).

## Probarlo en local

No hay que compilar nada ni instalar dependencias:

```bash
python3 -m http.server 8000 --directory site
```

Y abre <http://localhost:8000>.

## Horarios al día

Renfe publica unos 30 días de horarios. Una acción de GitHub los descarga los lunes y los jueves y vuelve a publicar la web. Para hacerlo a mano:

```bash
python3 tools/update_timetable.py
```

GitHub desactiva las tareas programadas tras 60 días sin actividad en el repositorio. Si pasa, se reactivan desde la pestaña *Actions*.

## GPS en directo (opcional)

El navegador no puede leer directamente los datos en directo de Renfe, porque su servidor no lo permite desde otras webs. `gps-worker/` es un pequeño proxy para Cloudflare Workers que lo resuelve:

```bash
cd gps-worker
npx wrangler deploy
```

Después, pon la dirección que te dé en `site/index.html`:

```html
<meta name="feve-live" content="https://feve-enkarterri-gps.TU-USUARIO.workers.dev">
```

Con eso los trenes siguen su posición real y aparecen los retrasos.

## Cómo está hecho

JavaScript sin framework y [Three.js](https://threejs.org/).

| Ruta | Contenido |
| --- | --- |
| `site/app.js` | Interfaz, reloj, movimiento de los trenes y cámaras |
| `site/mundo.js` | Terreno, edificios, bosque, vía, estaciones y tráfico |
| `site/trenes.js` | Modelos 3D de los trenes |
| `site/loader.js` | Escena de carga |
| `site/data/` | Horarios, vía, relieve, mapa y edificios |
| `tools/` | Actualización de horarios |
| `gps-worker/` | Proxy opcional para el GPS |

## Datos

- Horarios: [Renfe Data](https://data.renfe.com/).
- Mapa: © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright), con licencia ODbL, a través de [OpenFreeMap](https://openfreemap.org/) y [OpenMapTiles](https://openmaptiles.org/).
- Relieve: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/).
