# Feve Enkarterri

Los horarios de los trenes de FEVE entre Bilbao, Sodupe, Balmaseda y Karrantza, sobre un mapa en 3D donde ves por dónde va cada tren.

**[Abrir la web](https://jonanderai.github.io/feve-enkarterri/)**

![El tren de Santander pasado Sodupe, seguido por la cámara](docs/mapa.jpg)

Es un proyecto de hobby, hecho para consultar los horarios de forma más rápida y visual. No es oficial ni tiene relación con Renfe, Adif o la antigua FEVE. Si te juegas un viaje importante, comprueba la hora en [Renfe](https://www.renfe.com/es/es/cercanias/cercanias-bilbao/horarios).

## Qué puedes hacer

- **Ver los próximos trenes de tu estación** en cada sentido, con los minutos que faltan y a cuántas paradas están.
- **Buscar un viaje** entre dos estaciones, para hoy o para las próximas semanas.
- **Consultar la tabla completa** de cada línea, también hasta Santander.
- **Seguir un tren** en el mapa: con la cámara entre el tren y tu estación mientras llega, de lado, desde arriba, desde la cabina o con cámara de cine.
- **Cambiar de mapa** entre maqueta blanca y realista, que se hace de noche a su hora.

| Móvil | Modo realista, de noche |
| --- | --- |
| <img src="docs/movil.jpg" width="230" alt="Próximos trenes en Sodupe, en el móvil"> | <img src="docs/noche.jpg" width="560" alt="Un C4 de noche en el modo realista"> |

## Qué es real y qué no

| Real | Recreado |
| --- | --- |
| Horarios oficiales de Renfe, festivos incluidos | Posición de los trenes: se calcula con el horario, salvo que actives los datos en directo |
| Trazado de la vía, túneles y puentes | Modelos de los trenes, basados en la serie 3600 (Balmaseda) y la 2400 (Santander) |
| Relieve (con la altura exagerada 1,5 veces), ríos, carreteras y edificios | Ventanas, tejados, árboles, coches y forma de los puentes |

Sin los datos en directo no se ven los retrasos. Para eso está el [visor de Renfe](https://tiempo-real.renfe.com/) o el apartado de abajo.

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

## Datos en directo (opcional)

Renfe publica la posición, el retraso y las cancelaciones de cada tren, pero su servidor no deja leerlos desde otra web. `gps-worker/` es un pequeño intermediario para Cloudflare Workers que lo resuelve. Con el plan gratuito basta.

[![Desplegar en Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/JonanderAI/feve-enkarterri/tree/main/gps-worker)

O desde la terminal:

```bash
cd gps-worker
npx wrangler deploy
```

Después, pon la dirección que te dé en `site/index.html`:

```html
<meta name="feve-live" content="https://feve-enkarterri-gps.TU-USUARIO.workers.dev">
```

Con eso los trenes siguen su posición real y aparecen los retrasos, los trenes cancelados y los avisos de la línea.

## Cómo está hecho

JavaScript sin framework y [Three.js](https://threejs.org/).

| Ruta | Contenido |
| --- | --- |
| `site/app.js` | Interfaz, reloj, movimiento de los trenes y cámaras |
| `site/mundo.js` | Terreno, edificios, bosque, vía, puentes, estaciones y tráfico |
| `site/trenes.js` | Modelos 3D de los trenes |
| `site/loader.js` | Escena de carga |
| `site/data/` | Horarios, vía, relieve, mapa y edificios |
| `tools/` | Actualización de horarios |
| `gps-worker/` | Intermediario opcional para los datos en directo |

## Datos

- Horarios: [Renfe Data](https://data.renfe.com/).
- Mapa: © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright), con licencia ODbL, a través de [OpenFreeMap](https://openfreemap.org/) y [OpenMapTiles](https://openmaptiles.org/).
- Relieve: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/).
