# Avatar V5.32: armonía facial, cráneo conservado

V5.32 conserva la mandíbula y el cráneo restituidos en V5.27. Ajusta rasgos
secundarios para que el conjunto se lea de forma más equilibrada: cejas más
cortas y ligeras, sonrisa un poco más ancha y alta, y transiciones malares y
maxilares más continuas. No cambia el ancho mandibular ni la bóveda craneal.

La base de la decisión, sus números y límites están en
[referencias faciales V5.27](avatar-facial-proportions-v5.27.md). La muestra
colombiana se conserva como contexto de investigación y no se usa como molde
para alterar la referencia visual del personaje.

V5.28 a V5.31 fueron revisiones locales de nariz. V5.32 continúa con el
equilibrio entre rasgos sin deformar la silueta que se restauró en V5.27.

V5.27 retiró el remapeo vertical y el cambio de línea del cabello de V5.26,
restaurando el contorno original de mandíbula y cráneo.

V5.26 fue retirado porque el ajuste general de tercios afectó demasiado la
silueta. El registro de esa decisión está en
[la nota V5.26](avatar-facial-proportions-v5.26.md).

## V5.25: armonía facial y mandíbula

V5.25 sigue la referencia de topología por regiones. La piel ahora define
rebordes orbitales y supraorbitales, glabela, arcos cigomáticos, almohadillas
malares, concavidades submalares y temporales, transición nasolabial, filtrum,
maseteros, ángulos mandibulares, mentón y pliegue mentolabial. El relieve es
continuo y forma parte de la misma superficie craneofacial, sin volúmenes
aislados superpuestos.

El flujo de aristas contiene seis anillos concéntricos por ojo y puente nasal,
siete en la boca, seis en cada pómulo, sien y ángulo mandibular, y seis para el
mentón. En el GLB runtime estos contornos se triangulan; el archivo Blender
editable reconstruye quads para inspección.

También se reconstruyeron las dos orejas como superficies cerradas con hélice,
antihélice, concha, trago, antitrago y lóbulo integrados. La revisión geométrica
incluye su cierre, volumen y deformación junto con las demás superficies.

Las capturas de navegador están en [frente](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.25-face-portrait.png),
[tres cuartos](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.25-face-three-quarter.png)
y [perfil](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.25-face-profile.png).
La revisión de 378 poses no encontró errores geométricos; las dos orejas y la
cara permanecen cerradas. Khronos Validator reporta cero errores y advertencias,
y el E2E del laboratorio pasó. El gate permanece en `REVIEW_REQUIRED` por los
9 triángulos comprimidos de las manos ya registrados. Las métricas no certifican
calidad artística ni similitud porcentual con la ilustración.

## Historial V5.23: estructura craneal y armonía facial

Se ajustaron perfiles independientes para mandíbula, mentón, pómulos, sienes y
occipital. La bóveda craneal y el extremo del mentón se cierran con curvas
redondeadas; la mandíbula tiene un ángulo legible sin un relieve en forma de
cordón sobre la piel. La nariz se proyecta menos y los ojos quedan ligeramente
más próximos y bajos, con cejas y párpados colocados sobre la misma superficie.

La revisión encontró un defecto que los chequeos anteriores omitían: una
superficie cerrada también puede tener triángulos plegados. En V5.22, el nuevo
control reproduce 241 inversiones proyectadas en la región frontal. Los
anillos faciales V5.23 comparten rayos radiales y radios decrecientes; la curva
de sonrisa se reduce con cada anillo. La misma comprobación devuelve cero
inversiones frontales en V5.23. Esto revisa esa región de la superficie, no
constituye una prueba de ausencia de toda colisión en el avatar.

La evidencia del GLB activo está en
[`structure-v5.23.json`](../../apps/web/assets/avatars/signalink-avatar-v5/qa/structure-v5.23.json),
[`face-topology-v5.23.json`](../../apps/web/assets/avatars/signalink-avatar-v5/qa/face-topology-v5.23.json)
y [`facial-fold-regression-v5.23.json`](../../apps/web/assets/avatars/signalink-avatar-v5/qa/facial-fold-regression-v5.23.json).
Las capturas de Three.js muestran el rostro de frente, tres cuartos y perfil;
se comprueba por SHA-256 que el navegador cargue el GLB entregado.

La evaluación de 378 posturas terminó con cero errores geométricos; Khronos
glTF Validator devolvió cero errores y cero advertencias. El E2E cubre las tres
vistas, reproducción, pausa, morphs faciales y posturas de manos. El gate sigue
en `REVIEW_REQUIRED` por compresión local ya registrada en 6 triángulos de la
mano izquierda y 3 de la derecha.

Capturas reales de Three.js: [frente](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.23-face-portrait.png),
[tres cuartos](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.23-face-three-quarter.png)
y [perfil](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.23-face-profile.png).

Se conservan 43 articulaciones, un skin y 42 clips. La validación lingüística
LSB y la evaluación artística de semejanza siguen siendo independientes.

## Historial V5.22: flujo topológico facial y cuello anatómico

La cara conserva una superficie única, cerrada y de winding consistente. Se
densificaron las secciones alrededor del ángulo mandibular, la línea de la
mandíbula y el mentón para suavizar su transición con mejillas y sienes. Se
aumentaron los anillos conectados a seis por órbita y seis alrededor del puente
nasal; la boca usa siete. La nariz sigue integrada, no es una pieza cónica
superpuesta. Los abanicos del centro de cada parche terminan en un radio menor.
Al transformar la malla para el rig se conservan las normales suaves, en vez de
recalcularlas sobre los triángulos de runtime. También se suavizó la intensidad
de los relieves de pómulo, cuenca y ángulo mandibular para reducir pliegues
marcados bajo iluminación.

El cuello se sustituyó por una superficie con 23 secciones cerradas y 96
segmentos por sección. Los dos relieves esternocleidomastoideos pertenecen a la
misma malla. Al animar el giro de cabeza, su volumen varía entre 98,9 % y 100 %
del volumen de reposo, sin triángulos colapsados. Esto comprueba deformación
geométrica del rig, no colisiones ni simulación de tejidos.

El GLB conserva 43 articulaciones, un skin y 42 clips. La evaluación de 378
posturas no encuentra errores de malla; Khronos glTF Validator reportó cero
errores y cero advertencias. El gate geométrico sigue en
`REVIEW_REQUIRED` porque 6 triángulos de la mano izquierda y 3 de la derecha
se comprimen por debajo del 2 % de su área de reposo en alguna postura.

La malla es generada por código y el GLB runtime usa triángulos. La escena
Blender permite inspeccionar el flujo de aristas y reconstruye quads alrededor
de los rasgos donde los pares triangulares lo permiten. Esto mejora la
inspección técnica; no equivale a retopología manual, semejanza con la
ilustración ni validación lingüística LSB.

El informe topológico está en
[`face-topology-v5.22.json`](../../apps/web/assets/avatars/signalink-avatar-v5/qa/face-topology-v5.22.json)
y la auditoría estructural en
[`structure-v5.22.json`](../../apps/web/assets/avatars/signalink-avatar-v5/qa/structure-v5.22.json).

## Capturas y auditoría V5.22

El GLB activo, su tamaño y SHA-256 están registrados en
[`model_manifest.json`](../../apps/web/assets/avatars/signalink-avatar-v5/qa/model_manifest.json).
Las capturas del laboratorio y los informes detallados están junto a ese
manifiesto en `apps/web/assets/avatars/signalink-avatar-v5/qa/`.

## Historial V5.19

### Mandíbula, rasgos y peinado barrido

En esa versión se refinaron los perfiles de anchura de la mandíbula, se agregó
volumen suave a sienes, órbitas y pómulos, mejoró la proyección integrada del
puente nasal y se redujo la exposición vertical del ojo. El cuero cabelludo
conservó una shell cerrada con ondas asimétricas y surcos; la luz del laboratorio
se orientó para revelar esos volúmenes.

Capturas reales del navegador: [rostro](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.19-portrait.png),
[tres cuartos](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.19-three-quarter.png),
[perfil](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.19-profile.png).

El cambio mantiene 43 articulaciones, un skin y 42 clips. Es una mejora de
modelado procedural y lectura en el visor, no una réplica fiel de la ilustración
ni una validación lingüística. Las dimensiones y gestos siguen sujetos a
revisión artística y comunitaria.

## Historial V5.18: reconstrucción de estructura, superficie y deformación

Esta revisión reemplaza la geometría facial anterior por `avatar_head.py` y el
cabello por `avatar_hair.py`. Mantiene 43 articulaciones, un skin y 42 clips.
El modelo activo y su fuente Blender editable se describen en
[README del avatar](../../apps/web/assets/avatars/signalink-avatar-v5/README.md).

La revisión detectó dos defectos que las comprobaciones anteriores omitían:
la fórmula de colocación de ojos/labios no coincidía con la superficie del
cráneo; anular y dedo medio compartían raíz y se fusionaban en ambas manos.
La nueva auditoría reproduce el fallo con V5.17 y exige cuatro secciones de
dedos separadas, además del pulgar, en V5.18.

Se exponen cuello y mandíbula, se baja el pivote cervical, se integra nariz y
rasgos en una superficie compartida y se construyen párpados que cubren ojos
fijos. La apertura técnica mueve mentón y labio inferior; los morphs incluyen
normales. El cabello tiene volumen y surcos en una shell cerrada. Camisa y
cuello son geometría; se elimina la textura proyectada de ropa como estructura.

Las transiciones se remuestrean con PCHIP y la pronación de apoyo se reparte
sobre antebrazo y mano. Es mecánica por rig, sin dinámica libre ni colisiones
simuladas. No se presenta como un modelo LSB definitivo ni como una réplica de
la ilustración: la evaluación artística y lingüística siguen siendo independientes.

Capturas reales del navegador: [rostro](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.18-portrait.png),
[tres cuartos](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.18-three-quarter.png),
[perfil](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.18-profile.png).

## Historial V5.17: perfil facial, mandíbula y sombreado


El tamaño y SHA-256 del GLB V5.17 están en
`apps/web/assets/avatars/signalink-avatar-v5/qa/model_manifest.json`.
Conserva un skin, 43 articulaciones y 42 clips: 17 técnicos, 24 posturas
estáticas de letras y `HOLA` adaptado desde el avatar propio. Las posturas
siguen siendo estudios geométricos, no señas validadas.

## Cambios V5.17

- La cara ahora usa perfiles independientes de ancho y profundidad. Esto permite
  trabajar el mentón y la transición de mandíbula a mejilla sin depender de una
  esfera estirada.
- Corregí el winding del rostro: el intercambio de ejes invertía las normales
  de la malla y producía sombras desiguales en WebGL. La superficie ahora tiene
  normales orientadas hacia fuera.
- Marqué la transición pómulo-mandíbula, di más soporte al mentón y reduje el
  efecto de esfera estirada con un perfil lateral independiente.
- Integré las esferas oculares y afiné los párpados para que los ojos sobresalgan
  menos. La nariz tiene un puente continuo y una punta más legible sin añadir una
  pieza rígida sobre la cara.
- Equilibré la luz frontal del laboratorio para reducir la sombra de un solo lado.
- [Vista frontal](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.17-front.png)
  y [perfil](../../apps/web/assets/avatars/signalink-avatar-v5/qa/v5.17-profile-workbench.png)
  documentan el resultado. Es una mejora de proporciones y lectura de luz, no
  una coincidencia con la referencia.
- La auditoría estática encontró cero hallazgos bloqueantes; la revisión de
  deformación evaluó 378 poses, con cara, cabello y manos cerrados y geometría
  finita. No cubre morph targets ni evaluación artística. El artefacto conserva
  `REVIEW_REQUIRED`.
- La prueba visual manual cargó el GLB en el laboratorio local y recibió los 42
  clips sin errores de consola. No se ejecutó la suite E2E en esta iteración.

## Cambios V5.16

- Se estrecha un poco más el contorno bajo los pómulos y se llena el mentón para
  separar mejor la línea de la mandíbula.
- Se amplía la punta nasal de forma sutil y se suaviza su transición con el
  puente, manteniendo la nariz dentro de la superficie facial.
- Se amplía el volumen frontal del cuero cabelludo para que siga mejor el cráneo.
- La proporción de rasgos se revisó con la [guía universitaria de modelado de
  cabeza](https://courses.cs.washington.edu/courses/cse458/22au/content/projects/project2/),
  que recomienda comprobar silueta, planos y tercios faciales. Para el volumen
  base se consultaron la [guía planar de Blender Studio](https://studio.blender.org/training/stylized-character-workflow/5d3a1bd54bc3ff1bb9513d3e/)
  y su [guía de formas faciales](https://studio.blender.org/training/realistic-human-research/creating-facial-shapes/).
- El cabello y el perfil siguen necesitando trabajo artístico manual.

## Cambios V5.12

- Se sustituye la silueta facial esférica por secciones suaves independientes de
  sienes, pómulos, ángulos mandibulares y mentón, inspiradas en la guía anatómica.
- Se densifica la malla facial y se esculpen raíz, puente, punta redondeada,
  aletas y depresiones nasales integradas; el tamaño del GLB aumenta.
- Se acercan los labios a la piel y se amplían los límites de extracción del
  cabello para que la malla del cuero cabelludo quede cerrada.
- Los rasgos y la malla comparten el perfil para mantener la posición relativa.

## Cambios V5.11

- Se esculpen planos suaves en cejas, pómulos y mejillas, con una transición
  hacia mandíbula y mentón inspirada en la guía anatómica.
- El cálculo de relieve es compartido por la superficie facial y la colocación de
  los rasgos, para evitar que ojos o boca queden desplazados de la piel.

## Cambios V5.10

- La cabeza completa se reduce un 6 % alrededor del pivote del rig, incluyendo
  pelo, orejas, ojos y morphs, para conservar su alineación al girar.
- La mandíbula se estrecha bajo los pómulos con una transición hacia un mentón
  suave, sin modificar las animaciones ni las proporciones del cuerpo.

## Cambios V5.9

- Se conserva el ancho de los pómulos y se amplía la transición de mandíbula a
  mentón para quitar el final puntiagudo que produjo la iteración anterior.
- Se ajustan el puente y punta de la nariz, el relieve de pómulos, el párpado
  superior y el grosor de las cejas siguiendo la expresión de la referencia.
- Se da más volumen a la superficie de coronilla bajo los mechones. La cima queda
  compacta y el barrido del pelo vuelve a ser legible sin dejar mechones flotantes.
- Se conserva el mismo rig, skin, topología facial, clips y catálogo.

La comparación en el navegador debe revisar de nuevo mandíbula y silueta del pelo.
Sigue siendo una escultura procedimental estilizada, no una réplica exacta de la
referencia ni un rostro de realismo fotográfico.

## Cambios V5.8

- Se conserva el ancho de los pómulos, se alarga un poco el óvalo facial y se
  estrecha progresivamente la parte inferior para marcar el ángulo mandibular.
- Se reduce el volumen de la coronilla, se bajan y aplanan los mechones, y se
  oscurecen sus reflejos para que el peinado quede pegado al cráneo.

## Cambios V5.7

- Se esculpe una transición más humana de pómulos a mandíbula con mentón suave,
  se marca levemente la cuenca ocular y se reduce la altura de los ojos para que
  no parezcan tan abiertos. Los párpados superior e inferior enmarcan el iris.
- Se integran puente y punta de la nariz en una sola superficie facial para quitar
  el aspecto de pieza superpuesta.
- El cabello mantiene volumen sobre la frente, se prolonga por las sienes y suma
  mechones asimétricos y líneas finas que siguen la dirección del peinado.
- La animación facial sigue ligada a los elementos visibles y el GLB conserva
  43 articulaciones, 1 skin y 42 clips.

La captura del navegador permite revisar la silueta nueva, pero el peinado y el
rostro siguen siendo una aproximación procedimental, lejos de la referencia.
No afirmamos similitud del 60%; la comparación artística y la validación con
usuarios siguen pendientes.

## Cambios heredados de V5.6

- Se ensancha y redondea la cara, se suaviza la mandíbula y se aumenta el tamaño
  de los ojos. Las orejas reciben un pliegue interior y la sonrisa se suaviza.
- El cabello deja más espacio sobre las cejas y aumenta el contraste de los
  mechones.

## Cambios heredados de V5.5

- Se alarga la silueta facial, se añade volumen esculpido de puente y punta de
  nariz, se hacen más legibles cejas y sonrisa y se aplica un matiz suave de
  mejillas por vértice, evitando parches ovalados superpuestos.
- Se reduce el efecto de ojos saltones y se eliminan tubos de párpado que
  generaban puntas visibles en la vista frontal.
- El cabello recibe una línea asimétrica, más volumen lateral y mechones
  aplanados que siguen una dirección barrida. Continúa siendo geometría
  procedimental y todavía no reproduce la ilustración de referencia con alta
  fidelidad.
- Las mangas mantienen la malla continua, añaden estrechamiento progresivo hacia
  las muñecas y desplazan los codos para formar una curva más natural.
- El GLB pasa de 7.86 MB a 8.60 MB. Se conservaron el rig y los 42 clips.

La captura E2E en Three.js confirma la carga del GLB, el encuadre y el cambio de
poses del catálogo. No demuestra similitud del 60%, aprobación artística ni
validez lingüística. La correspondencia visual con la imagen sigue pendiente y
requiere continuar el trabajo de escultura del rostro y el cabello.

## Cambios V5.4

- Se corrige el orden anatómico de los cuatro dedos con respecto al pulgar y se
  amplía la separación de las falanges para que las posturas se lean mejor de
  frente.
- Los clips `QA_DACTILO_*` giran la palma de apoyo hacia el torso y relajan sus
  dedos; la otra mano ya no aparece como una segunda palma abierta durante el
  estudio de una letra, y la manga conserva su posición natural.
- Se extiende el torso a la cintura, se invierte y reencuadra el atlas de la
  chaqueta y se añaden solapas con skin al torso para que acompañen el rig.
- Se aumenta el volumen integrado de nariz, se ajusta la expresión facial y se
  añaden mechones pequeños fusionados visualmente con la silueta del cabello.
- Se mantiene el catálogo con búsqueda y filtros para saludos, letras y números;
  los clips disponibles aparecen separados de las referencias pendientes.

Las posturas son estudios geométricos de una lámina, no gestos LSB validados.
No se asignan a saludos ni a respuestas de atención.

## Cambios V5.3

- Se amplía el selector a saludos, alfabeto y números; el alfabeto aparece en
  una cuadrícula compacta inspirada en la lámina de referencia, con búsqueda,
  estado del clip y selección activa.
- Se da más margen al encuadre fijo para mantener cabeza y manos visibles al
  inspeccionar las poses del rig.
- Se crean posturas de estudio para las letras estáticas A–Y disponibles en la
  lámina (sin J, Ñ, CH, LL, RR ni Z). La N se muestra como una aproximación
  visual diferenciada de M.
- CH, J, LL, Ñ, RR y Z quedan visibles pero deshabilitadas porque requieren
  trayectoria. Los números 1–10 también se muestran como pendientes de una
  referencia legible para evitar inventar posturas a partir de miniaturas.
- El E2E compara capturas WebGL de A, B, C, L, N e Y para comprobar que las
  selecciones mueven los dedos y no solo cambian el nombre del clip.
- Cada una de las 24 posturas tiene un clip exacto `QA_DACTILO_<letra>` y se
  reproduce en el visor de estudio. No se enlaza al catálogo de saludos ni a
  respuestas automáticas.

Las 24 poses son interpretaciones geométricas bidimensionales de una lámina;
no incorporan validación con una persona hablante de LSB. Las trayectorias,
orientaciones y el uso lingüístico siguen pendientes. `QA_DACTILO_*` describe
material de revisión del rig, no una traducción.

`qa/model_manifest.json` registra los 42 clips del V5.17. La auditoría V5.17 dio
`REVIEW_REQUIRED`; no es certificación del modelo ni de su fidelidad facial.

## Refinamiento V5.2

- Se redondea la mandíbula, se alisa la superficie del rostro y se añaden
  volúmenes sutiles en las mejillas y párpados para mejorar el rostro de frente.
- Se da más volumen al peinado hacia un lado, manteniendo el mismo rig.
- Cada pieza facial almacena solo el morph target que utiliza; los párpados no
  cargan morphs faciales que nunca activan.
- Se eliminan del GLB dos materiales que no usaba ninguna malla.
- El encuadre del visor se acerca ligeramente a rostro y manos. Three.js usa
  renderizado bajo demanda cuando el avatar está quieto y render continuo solo
  mientras corre un clip.
- El selector marca “Verificar modelo” si aún no conoce los clips del GLB,
  conserva el estudio activo al abrir/cerrar el listado de saludos y sigue
  rechazando coincidencias parciales de animación.

Los detalles de rostro, peinado, morphs, encuadre y renderizado bajo demanda
descritos en esta sección se conservan en V5.4.

## Correcciones establecidas en V5.1

- El rostro deja de proyectar una ilustración con pelo y orejas sobre una esfera.
  Cráneo, nariz, ojos, cejas, boca y cabello usan geometría y siguen Head.
- Cabello continuo y unión cuello/cabeza más limpia durante el giro.
- Los pivotes de dedos coinciden con su eje geométrico. Los pesos se mezclan
  dentro de cada dedo; la palma deja de influir sobre todas las falanges.
- Las pruebas faciales actúan sobre los elementos visibles: cierre de ojos,
  cejas y boca, además de la piel. Son controles técnicos limitados.
- `HOLA` transfiere direcciones de articulaciones y marcos de palma de la
  animación propia anterior; no copia quaterniones entre rigs incompatibles.
- `/avatar-lab` permite pausar en un tiempo exacto y reiniciar de verdad.
- Atención carga el avatar bajo demanda para `HOLA`; las otras expresiones sin clip
  conservan su estado de no disponibilidad y el texto visible.

## Evidencia de V5.1

`qa/khronos-v5.1.json`: validador oficial Khronos glTF Validator,
0 errores, 0 advertencias y 2 avisos informativos por materiales sin uso.
`qa/deformation-v5.1.json`: 189 poses muestreadas en 21 clips, coordenadas
finitas/acotadas; cabeza y ambas manos cerradas y de winding consistente.
Esta prueba CPU evalúa skinning, no las deformaciones de morph targets.

E2E local con Chromium/WebGL: carga del GLB y clips, reproducción/pausa,
inspección de giro de cabeza, puño, muñeca, parpadeo y HOLA.
La prueba autenticada intentó iniciar sesión con la cuenta facilitada y quedó
bloqueada en la petición de Auth por `ERR_TUNNEL_CONNECTION_FAILED`. No se
modificaron permisos ni se guardaron credenciales.

## Límites lingüísticos

El catálogo cita el Módulo 1, pero no conserva los videos de referencia.
La adaptación de HOLA mantiene la intención del clip provisional; no constituye
una corrección lingüística contrastada ni una seña LSB validada. Para revisar
configuración, orientación, ubicación, trayectoria, contacto y componentes no
manuales necesitamos una ejecución LSB de referencia y revisión competente.
Los otros 18 saludos aún no tienen clips disponibles. No se asignan pruebas
`DEMO_*` a sus etiquetas.

El ONNX de referencia (7,206,466 bytes) tiene entrada `[1,30,138]` y salida
`[1,58]`, verificadas cargando el archivo con ONNX Runtime. Es un clasificador:
no contiene un diccionario de animaciones ni genera poses 3D. Puede apoyar
el análisis de capturas, pero no certificar las animaciones del avatar.

Ruta recomendada: referencia autorizada LSB → landmarks originales 3D de manos,
pose y rostro → adaptación al rig/IK y corrección de contactos → revisión LSB →
clip identificado exactamente en el catálogo. Las 138 características del
clasificador no bastan para reconstruir todas las articulaciones y la cara.

## Revisión adicional del proyecto Villca (26-10-2026)

La captura de la interfaz y su lámina coinciden con
[`imagenes/abecedario.png`](https://github.com/freddxvill/Proyecto_Traductor_de_la_LSB/blob/50ea19478709fcbb9f9ac4584f4d27ed59329c4f/imagenes/abecedario.png).
La lámina es una referencia visual de dactilología y números, no contiene los
saludos; algunas letras muestran flechas y requieren movimiento. La imagen sola
no aporta profundidad, cronología completa, ni expresa licencia o procedencia
individual de las fotografías. No se redistribuye en SignaLink.

El [README upstream](https://github.com/freddxvill/Proyecto_Traductor_de_la_LSB/blob/50ea19478709fcbb9f9ac4584f4d27ed59329c4f/README.md)
declara 5.800 secuencias, 58 clases y gestos estáticos y dinámicos. El
[notebook de captura](https://github.com/freddxvill/Proyecto_Traductor_de_la_LSB/blob/50ea19478709fcbb9f9ac4584f4d27ed59329c4f/utils/Recolecion_Secuencias_datos.ipynb)
muestra extracción de 138 características por fotograma y guardado Zarr/NumPy.
El árbol revisado incluye el notebook y los modelos, pero no los archivos Zarr,
las grabaciones originales ni clips de ejecución de saludos. No consta que se
conserven videos; el notebook mostrado guarda características procesadas.

El [código de clases](https://github.com/freddxvill/Proyecto_Traductor_de_la_LSB/blob/50ea19478709fcbb9f9ac4584f4d27ed59329c4f/clases.py)
asigna `HOLA=39`, `BUENOS DIAS=40`, `GRACIAS=41`, `POR FAVOR=42` y `NOMBRE=50`.
Esas salidas son etiquetas de reconocimiento; no contienen la ejecución de
esas señas. Hay discrepancias en la tabla del README: presenta `P` tanto para
27 como para 28, mientras el código asigna `P=27` y `Q=28`; el índice 0 se
escribe `O` en código y `0` en la tabla. Se debe aclarar con el autor antes de
considerar la clase 0 un número o una letra. La lámina incluye CH y RR, pero
no aparecen como clases separadas en el diccionario del modelo.

Siguiente paso útil: contrastar las posturas dactilológicas de la lámina con
una referencia autorizada y una persona competente en LSB; para saludos se
requieren videos u otro material específico. Solicitar al autor información
sobre el corpus y sus permisos puede ayudar, pero incluso el Zarr procesado no
recupera íntegramente el 3D ni los componentes faciales.

## Estudios de posturas dactilológicas

El laboratorio incorpora `QA_DACTILO_A` a `QA_DACTILO_Y` para las 24 letras
estáticas enumeradas arriba. Son posturas manuales aproximadas, interpretadas
visualmente desde la lámina del proyecto Villca. Sirven para inspeccionar dedos
y palma, no son animaciones lingüísticamente validadas y no se reproducen como
traducciones en Atención. CH, J, LL, Ñ, RR y Z requieren movimiento; los diez
números esperan referencias más legibles.

## Refinamiento visual y acceso desde catálogo

La boca sigue la superficie del rostro con una curva continua y el cabello añade
mechones fundidos con la capa base, unidos a la cabeza. Las posturas de las
letras permiten inspeccionar flexión, apertura y separación de dedos. Siguen
siendo aproximaciones pendientes de revisión. El laboratorio selecciona clips
por identificadores exactos y la sesión de atención queda abierta.

## Selector de clips en Atención

La escena incluye un catálogo con saludos y las 24 posturas dactilológicas
provisionales. El selector busca por categoría y reproduce únicamente los
identificadores presentes en el GLB; las expresiones sin clip indican su
indisponibilidad. Explorar la escena no altera el borrador de la respuesta.
Se aclararon los puños del rig para acercarlos a la referencia visual.
Las posturas siguen pendientes de revisión lingüística y no se usan para
formar palabras de manera automática.
