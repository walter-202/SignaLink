# Avatar V5.32: armonía de rasgos y cráneo conservado

Prototipo técnico articulado para el visor web. El GLB activo está en
`apps/web/public/avatars/signalink_avatar_v5_refined.glb`; tamaño, SHA-256,
rig y clips están registrados en `qa/model_manifest.json`.

## V5.32: equilibrio entre rasgos

Se conserva la restitución V5.27 del contorno mandibular, el cráneo y la línea
del cabello. Para equilibrar el rostro, se acortan y afinan las cejas, se
ensancha y eleva apenas la sonrisa, y se suavizan los planos malares y maxilares
para unir mejor ojos, nariz y boca. No cambia el ancho mandibular ni la bóveda
craneal.

La investigación y sus límites están en
[`referencias faciales V5.27`](../../../../docs/research/avatar-facial-proportions-v5.27.md).

La auditoría de estructura muestreó 378 posturas sin errores geométricos; la
cara y ambas orejas siguen cerradas y no tienen triángulos faciales invertidos.
Khronos glTF Validator informó cero errores y advertencias. Playwright E2E
cargó el SHA-256 del GLB activo y revisó frente, tres cuartos, perfil,
animación, morphs y posturas de manos. La auditoría aún marca 6 triángulos de
la mano izquierda y 3 de la derecha con compresión local; el gate sigue en
`REVIEW_REQUIRED`. Estas comprobaciones no certifican calidad artística,
similitud porcentual ni validez lingüística LSB.

Capturas E2E: [frente](qa/v5.32-face-portrait.png),
[tres cuartos](qa/v5.32-face-three-quarter.png) y
[perfil](qa/v5.32-face-profile.png).

Informes: [`face-topology-v5.32.json`](qa/face-topology-v5.32.json),
[`structure-v5.32.json`](qa/structure-v5.32.json),
[`audit_v5.32.json`](qa/audit_v5.32.json) y
[`gltf-validator-v5.32.json`](qa/gltf-validator-v5.32.json).

## V5.31: transición redondeada hacia la base nasal

V5.31 suavizó la base nasal y densificó los contornos de la punta sin modificar
el cráneo ni la mandíbula.

## V5.30: punta redondeada y transición nasal

V5.30 redujo el volumen del dorso y añadió secciones alrededor del ápice para
sostener una curvatura más continua en la silueta. V5.31 da mayor continuidad
al volumen entre punta y base nasal.

## V5.29: transición nasal y narinas

V5.29 redujo el volumen del dorso, ensanchó la punta y orientó las narinas en
diagonal hacia abajo.

## V5.28: primera revisión nasal local

V5.28 ensanchó y redondeó la punta y orientó hacia abajo las narinas, sin
alterar la silueta mandibular restaurada en V5.27.

## V5.27: restitución del cráneo

V5.27 retiró la compresión global del tercio inferior y devolvió la anchura de
mandíbula y la línea de cabello originales. Sus mediciones y la explicación de
por qué no se impone una plantilla antropométrica están en
[`referencias faciales`](../../../../docs/research/avatar-facial-proportions-v5.27.md).

## V5.26: revisión retirada

El intento de ajustar los tercios con una muestra antropométrica externa
levantó el cabello y comprimió demasiado la mandíbula. Se conserva su nota
como historial, pero ya no es el modelo activo:
[`decisión y restitución`](../../../../docs/research/avatar-facial-proportions-v5.26.md).

## V5.25: estructura facial continua

La referencia anatómica se aplicó a la piel de la cara: surcos orbitales y
reborde supraorbital, glabela, arcos cigomáticos, almohadillas malares,
transición submalar, sienes, soporte nasolabial, filtrum, maseteros, ángulos
mandibulares, mentón y pliegue mentolabial. Estos volúmenes comparten una sola
superficie facial cerrada. Los anillos de seis divisiones ahora rodean además
cada pómulo, sien y ángulo mandibular, y el mentón recibe un anillo propio.

Esta revisión suaviza el arco cigomático, la transición submalar y el color de
las mejillas para que la luz no dibuje una franja oscura; ensancha el contorno
mandibular en el ángulo y refuerza con suavidad el plano maseterino. Conserva
la superficie cerrada y los bucles faciales indicados por la referencia.

Las orejas se reemplazaron por dos superficies cerradas con relieves integrados
para hélice, antihélice, concha, trago, antitrago y lóbulo. Se mantiene la
geometría estilizada del personaje; estos cambios mejoran los planos y la
lectura anatómica, pero no equivalen a una retopología artística manual ni
garantizan semejanza métrica con la ilustración.

El reporte [`face-topology-v5.25.json`](qa/face-topology-v5.25.json) registra
los contornos, volúmenes y relieve en milímetros. La cara conserva 28.156
vértices; cada oreja es una superficie cerrada de 3.458 vértices. El análisis
geométrico no mide parecido artístico.

## Corrección de topología en V5.23

Esta revisión corrige una falla de V5.22: los anillos de nariz y boca se
cruzaban aunque la malla estuviera cerrada. Cada anillo ahora usa los mismos
rayos de su borde y radios decrecientes; la curvatura de sonrisa también
disminuye hacia el centro. La nueva comprobación encuentra 241 triángulos
invertidos en la región frontal del GLB V5.22 y cero en V5.23.

Los perfiles independientes de ancho y profundidad definen un ángulo
mandibular más claro, mentón menos puntiagudo, pómulos más altos y sienes
contenidas. Los cierres del cráneo y del mentón son redondeados; los ojos se
acercan y descienden ligeramente para equilibrar frente y tercio inferior.
La nariz tiene menor proyección y acompaña las nuevas cuencas orbitales.

- La cara conserva una sola superficie cerrada y añade secciones de contorno
  densificadas a lo largo de mandíbula, ángulo mandibular, mentón, sienes y
  órbitas. La cara tiene seis anillos por ojo, seis en el puente nasal y siete
  en la boca; la nariz sigue integrada en la superficie. El exportador conserva
  las normales suaves después de escalarla; también se redujo la
  intensidad del relieve lateral para atenuar surcos marcados bajo iluminación.
- El cuello ahora usa una malla anatómica con 23 secciones cerradas y 96
  segmentos por sección. Dos relieves esternocleidomastoideos forman parte de
  la piel de la malla, no son tubos superpuestos. El volumen está ligado al rig
  y se comprobó durante el giro de cabeza.
- La escena Blender editable reconstruye los bucles faciales como quads donde
  el flujo de aristas lo permite. El GLB runtime queda triangulado según glTF.
- Se conserva el barrido lateral del peinado, un skin y 43 articulaciones. Los
  42 clips son pruebas de rig y estudios de postura; no constituyen traducción
  LSB certificada.

Los informes `qa/structure-v5.25.json`, `qa/audit_v5.25.json` y
`qa/gltf-validator-v5.25.json` describen la geometría exportada. La malla se
revisó en 378 poses sin errores geométricos; Khronos glTF Validator reporta
cero errores y advertencias. El E2E del laboratorio pasó con el GLB activo. El
gate queda en `REVIEW_REQUIRED` por 6 triángulos comprimidos en la mano
izquierda y 3 en la derecha. No se midieron colisiones ni simulación física.

## Inspección y verificación

La fuente procedimental y el `.blend` editable permiten revisar la estructura
en Blender. `/avatar-lab` carga el mismo GLB que usa el flujo web. Las capturas
E2E de V5.25 están en `qa/v5.25-face-*.png` (frente, tres cuartos y perfil).

Desde `source/`, regenerar y auditar con:

```sh
python -m pip install -r requirements.txt
python build_signalink_avatar_v5.py --output ../../../../public/avatars/signalink_avatar_v5_refined.glb --resolution .0095
python audit_signalink_glb_v4.py ../../../../public/avatars/signalink_avatar_v5_refined.glb --json ../qa/audit_v5.32.json
python qa_avatar_structure.py ../../../../public/avatars/signalink_avatar_v5_refined.glb --json ../qa/structure-v5.32.json
python qa_face_topology.py ../../../../public/avatars/signalink_avatar_v5_refined.glb ../qa/structure-v5.32.json --json ../qa/face-topology-v5.32.json
blender -b --python prepare_avatar_blend.py -- ../../../../public/avatars/signalink_avatar_v5_refined.glb ../signalink_avatar_v5_editable.blend
blender -b --python render_avatar_review.py -- ../../../../public/avatars/signalink_avatar_v5_refined.glb /tmp/signalink-avatar-review
```

La reconstrucción quad es automática y orientada a inspección; no reemplaza una
retopología manual. Los relieves faciales y del cuello son aproximaciones
procedimentales que aún requieren revisión artística.
