# Entrenamiento neuronal en SignaLink

[Mapa de la PWA](README.md) · [Versiones del estudio](incremental.md) · [Entrenador](../../model-lab/neural/train_lsb.py) · [Migración de QA](../../supabase/migrations/20261226043155_signalink_training_neural_jobs.sql)

![Recorrido completo desde el panel hasta el archivo ONNX](figures/C-entrenador.svg)

<a id="registro"></a>
## Registro de modelos del laboratorio

![Medición, criterios de promoción y reversión en QA](figures/W-registro.svg)

En **Laboratorio → Entrenamiento → Banco LSB**, fija o abre el [banco de evaluación](#banco), compara dos revisiones y revisa **Registro de modelos**. Al promover una candidata, la próxima comparación de ese banco parte de ella. Es una decisión humana de QA. La cámara, las reglas de selección por nivel y los modelos publicados de Atención siguen intactos.

### Qué se exige para ampliar el vocabulario

La [política lsb-qa/v1](../../apps/web/src/features/model-lab/training-registry.ts) aplica los siguientes criterios en conjunto.

- La revisión debe ser posterior y tener pesos distintos. Si ya hay una referencia central, debe ser la base de la comparación. La candidata conserva todas las salidas previas y añade al menos una.
- El banco y la candidata cubren las 42 glosas básicas. Una sola toma antes correcta que ahora falla bloquea la promoción en cualquier nivel. El número de aciertos debe subir y la media por glosa debe mantenerse o mejorar.
- Cada glosa de la candidata necesita al menos tres participantes y un 80 % de aciertos. Con tres tomas por glosa tienen que acertarse las tres. Es un umbral inicial para el laboratorio. Antes de pasar a uso real hace falta evaluar la diversidad de participantes, las variantes regionales y la calidad lingüística con la comunidad sorda.
- Se requieren al menos 30 inferencias, una por toma, un percentil 95 de hasta 33 ms y una memoria medible de hasta 64 MiB. Una lectura incompleta impide promover. Los dos presupuestos son provisionales.

### Qué mide el navegador

Cada revisión se ejecuta por separado en un worker de un hilo. El búfer de tomas pasa de uno al siguiente. Se mide aparte el inicio de la sesión ONNX y se descartan cinco inferencias de calentamiento. Los tiempos incluyen la copia de la entrada, la ejecución y la elección de la glosa con mayor puntuación. No incluyen la descarga, la captura ni MediaPipe.

La [instrumentación WASM](../../apps/web/public/evaluation-runtime-v1.mjs) consulta la capacidad de la memoria lineal al terminar. Se suman los bytes del ONNX, el banco y los tensores externos de entrada y salida. La suma excluye el resto del proceso, la interfaz y los picos transitorios. Al actualizar ONNX Runtime repite la prueba del banco para comprobar la lectura del búfer. Valida con equipos físicos y la cámara activa antes de fijar presupuestos de producto.

### Promover y volver atrás

1. Guarda la comparación y comprueba las pérdidas por participante, departamento y nivel. En **Promover en QA** confirma el cambio. El panel verifica otra vez la cuenta, la huella del banco, la procedencia y los pesos. Solo sirve la comparación en memoria.
2. La [función de Supabase](../../supabase/migrations/20261227190537_signalink_training_registry.sql) comprueba la identidad de la sesión, la membresía con permiso de revisión, la actividad del personal, la cohorte y la versión vigente. La tabla tiene RLS y carece de permisos de acceso directo para clientes. Solo se devuelve el historial de la propia cuenta y versión. El primer cambio fija la huella. Si cambia el contenido del banco, crea una versión nueva.
3. La función bloquea la fila de membresía y comprueba el número esperado de eventos. Si otra pestaña o equipo se adelanta, pulsa **Actualizar banco**. Si falla la red tras confirmar, comprueba primero el historial. No se encolan escrituras sin conexión. El navegador conserva para descarga los eventos locales anteriores sin importarlos al servidor.
4. **Volver a** verifica el destino y pausa las pruebas nuevas. **Historial central** permite descargar los cambios, etapas, huellas y mediciones. El historial está asociado a la vida del dataset, con eliminación en cascada al borrar la versión. No sustituye a un registro externo inmutable.

<a id="distribucion"></a>
## Distribución progresiva en los dispositivos de QA

![Comprobaciones por cuenta, navegador, nivel y perfil](figures/X-distribucion.svg)

Una promoción empieza en el 10 %. La ampliación manual sigue al 50 % y luego al 100 %. Pausar fija 0 %. Reanudar vuelve al 10 %. Al revertir hasta la base inicial se necesita otra promoción. La selección usa un número aleatorio de 0 a 99 guardado localmente por cuenta y banco. Entran los números menores que la etapa. Un solo navegador puede quedar fuera hasta el 100 %. Limpiar los datos del sitio cambia la asignación. Este reparto de prueba carece de valor como control de acceso. El permiso proviene del servidor.

| Perfil provisional | Condición de entrada | ONNX | Memoria contabilizada | p95 |
|---|---|---:|---:|---:|
| Ahorro | Ahorro de datos, capacidad desconocida o por debajo de Estándar | 1 MiB | 32 MiB | 16 ms |
| Estándar | Al menos 4 hilos lógicos y 4 GiB declarados | 2 MiB | 48 MiB | 25 ms |
| Alto rendimiento | Al menos 8 hilos lógicos y 8 GiB declarados | 4 MiB | 64 MiB | 33 ms |

El [selector](../../apps/web/src/features/model-lab/training-delivery.ts) exige 42 glosas sin contar el control de espacio. Presentación contiene 48, Profesiones 54 y Ciudades 51. Las dos ramas comparten Presentación. General tiene 57. Cuando faltan señas, solo se ofrece un nivel previo completo. Si el modelo excede el presupuesto se bloquea la descarga, porque filtrar etiquetas no reduce su tamaño. La selección no cambia el modelo v4 de Atención.

Al pulsar **Probar en este dispositivo**, la [interfaz](../../apps/web/src/features/model-lab/TrainingDistribution.tsx) comprueba la etapa al inicio, antes de descargar y al terminar. La prueba mide el modelo entero y muestra el nivel que cubre. No produce una precisión por nivel. Una pausa durante el cálculo invalida el resultado al terminar. Los pesos se verifican y la sesión se libera al finalizar. No hay precarga de todas las revisiones ni instalación permanente del ONNX.

La función comprueba salidas, existencia de tres personas por etiqueta, cantidades, huellas de trabajos y tamaño del artefacto. El cliente calcula aciertos, origen, huella del banco y consumo. Las cifras son declaradas por el navegador. Antes de distribuir en Atención harían falta evaluación independiente de los pesos, validación lingüística, ensayo en equipos físicos y una decisión de publicación separada. La primera versión almacena el historial por banco en JSONB. Si crece el número de eventos, conviene paginarlo y separar los eventos de la referencia actual.

<a id="banco"></a>
## Banco de evaluación LSB

![Banco de evaluación, revisión del origen y comparación por toma](figures/V-banco.svg)

En **Laboratorio → Entrenamiento → Banco LSB** selecciona el dataset que contiene las grabaciones reservadas. La selección del banco es independiente de las versiones que entrenaron a los modelos. El estudio sigue siendo el origen de las tomas con permiso de uso, revisión lingüística y grupos separados.

### Conservar una referencia repetible

1. **Fijar banco** incluye todas las tomas del grupo de prueba de la versión elegida. Se admiten de 1 a 2048 tomas por evaluación y hasta 10 000 registros en el dataset. Una sola toma permite probar la integración, pero es insuficiente para concluir que una seña se reconoce bien.
2. **Guardar manifiesto** descarga un JSON con esquema, versión, condición sintética, cantidad y huella SHA-256. La huella cubre el orden estable por identificador de toma, los metadatos de prueba normalizados y los valores de entrada remuestreados a 30 × 138. El manifiesto no contiene grabaciones, vectores, códigos individuales ni claves. La huella identifica el contenido, sin autenticar por sí sola quién hizo la prueba.
3. En otra sesión usa el mismo dataset y **Abrir manifiesto**. Si cambian las entradas o falta el permiso de acceso, la verificación falla. No se crea una copia permanente de las grabaciones. La reserva se puede repetir mientras la versión exista y siga autorizada. Conserva el manifiesto con el registro de la evaluación.
4. Elige **Base** y **Candidata** entre los trabajos neuronales terminados de la misma cohorte sintética o real. Solo se ofrecen las últimas cien revisiones compatibles. El [evaluador](../../apps/web/src/features/model-lab/training-bank-run.ts) comprueba también los modelos de origen, incluso fuera de esa lista. Si una toma o participante reservado aparece en entrenamiento o validación de alguna revisión, se interrumpe la comparación. Mantén códigos estables por participante entre versiones, ya que un cambio de identidad no puede detectarse solo con metadatos.
5. **Comparar modelos** descarga dos ONNX, valida sus huellas y los ejecuta cada uno en su propio [worker](../../apps/web/public/evaluation-worker-v2.mjs) con un hilo WASM y una sesión a la vez. Ambos reciben el mismo búfer, de hasta 32,4 MiB para 2048 tomas. La lectura por páginas puede traer también filas de otros grupos. Solo las de prueba llegan a la inferencia. Se comprueban otra vez versiones, trabajos y origen antes de mostrar resultados. Es una verificación de cliente, sin transacción entre esas lecturas.
6. **Descargar comparación** exporta las revisiones con sus huellas y orden de salidas, la identidad del banco y resultados agrupados. Los códigos de participante se sustituyen por alias propios del banco. Protege el informe, ya que grupos pequeños podrían permitir reconocer personas.

### Interpretación y decisión

La [comparación](../../apps/web/src/features/model-lab/training-bank.ts) usa la glosa con mayor puntuación en cada toma aislada y no presupone que los índices coincidan. Se muestran exactitud por toma y media sin ponderar de los aciertos relativos por glosa. Se distinguen etiquetas comunes, nuevas, retiradas y sin cobertura en ambos modelos. Toda toma antes correcta que se pierde cuenta, incluso si otra del mismo grupo se recupera. Las 42 glosas básicas se comprueban aparte del control de espacio.

El desglose por nivel usa el vocabulario curricular de SignaLink, no una dificultad lingüística validada. Las etiquetas fuera del currículo quedan como ampliaciones sin nivel. Departamento y participante permiten detectar concentración del banco. Antes de considerar un reemplazo revisa las pérdidas básicas, los grupos poco representados y las variantes regionales con personas sordas y especialistas. La prueba no valida la segmentación en vivo ni los umbrales de Atención. Tampoco publica modelos. Para evitar ajustar el modelo al examen, usa validación en los ciclos de mejora y conserva una evaluación final independiente con participantes nuevos.

### Prueba local reproducible

Desde `apps/web`, con las dependencias del proyecto, Node 24, Chromium, esbuild, playwright-core y @electric-sql/pglite 0.3.14 disponibles

```bash
pnpm copy:onnxruntime-wasm
node qa/registry-permissions.mjs
node qa/model-delivery.mjs
SIGNALINK_CAPTURE=1 node qa/evaluation-bank.mjs
node qa/neural-panel.mjs
node qa/visual-requests.mjs
```

El [ensayo de QA](../../apps/web/qa/evaluation-bank.mjs) ejecuta tres grafos ONNX deterministas, con 42 y 44 salidas y órdenes distintos, en Chromium de escritorio y móvil emulado. El registro ejecuta la migración en PGlite. La identidad, los datos auxiliares de Supabase y los vectores son simulados. Las 132 tomas de prueba cubren 44 glosas de tres participantes ficticios, uno por departamento. La base r5 acierta 126 y la candidata r6 acierta 131. En las 126 tomas comunes cae de 126 a 125 por una pérdida introducida en HOLA. Las seis nuevas se aciertan. El registro bloquea r6. La revisión r7 logra 132 aciertos y permite ensayar la promoción y la reversión a r5. Se comprueban también los límites, el cambio de cuenta, la retirada de revisiones, la persistencia y el conflicto entre dos pestañas. Las cifras no son estimaciones de rendimiento con personas reales.

<a id="refuerzo"></a>
## Refuerzo visual de señas LSB

![Diagnóstico, solicitud, consentimiento, revisión y nueva comparación](figures/U-refuerzo.svg)

En **Laboratorio → Entrenamiento**, una persona con acceso al estudio puede preparar nuevas tomas desde dos vistas. El flujo usa las versiones revisadas del estudio. No captura conversaciones de Atención ni alimenta el clasificador visual con los textos del laboratorio de diálogos.

| Vista | Señal de validación | Qué se compara |
|---|---|---|
| Aprendizaje | Errores y aciertos perdidos | El [clasificador local](../../apps/web/src/features/model-lab/training-learning.ts) combina centroides de la base y de las adiciones. Por toma calcula la media de los 138 canales y la diferencia entre sus dos mitades. Evalúa las mismas tomas de validación en ambas versiones. |
| Red neuronal | 65 % tasa de error + 35 % incertidumbre | El [entrenador](../../model-lab/neural/train_lsb.py) calcula la incertidumbre como uno menos el margen medio entre las dos probabilidades más altas. Un error puede tener muy poca incertidumbre. La sección usa las clases incluidas en el informe, que puede estar truncado. |

El [selector](../../apps/web/src/features/model-lab/TrainingRequests.tsx) antepone las 42 glosas básicas a las de ampliación y ordena cada grupo por aciertos perdidos y luego por prioridad. El espacio se verifica por separado como control de la cámara. El diagnóstico neuronal general conserva el orden de puntuación original. Ningún resultado del conjunto de prueba se usa para elegir tomas.

### Solicitar una toma

1. Selecciona la glosa y una de sus situaciones revisadas. El [vínculo](../../apps/web/src/features/model-lab/training-requests.ts) solo se obtiene de muestras de entrenamiento del dataset elegido. Si hay varias situaciones, se elige una explícitamente. Si no hay ninguna, o el dataset es sintético, no se habilita la solicitud.
2. **Preparar en el estudio** lleva la situación y una indicación temporal a la interfaz. La cámara permanece apagada. El [estudio](../../apps/web/src/features/model-lab/Studio.tsx) exige código de participante, referencia de consentimiento y confirmación de la autorización. Cambiar cualquiera de los dos códigos borra esa confirmación.
3. Antes de solicitar la cámara y antes de guardar, el navegador vuelve a consultar la versión y su vínculo con la situación. Si procede de la red neuronal también comprueba el estado y la huella del trabajo. Si faltan datos, la consulta falla o el participante está reservado para validación o prueba, el flujo se detiene. Estos controles de interfaz no sustituyen las políticas del servidor. Las consultas y el guardado son operaciones separadas.
4. La persona puede descartar la toma o guardarla sin audio. Solo se guarda la situación de grabación. La glosa propuesta no se asigna automáticamente. Continúan los controles de calidad, consentimiento para entrenamiento y revisión lingüística. La solicitud no crea una tarea remota ni persiste tras abandonar el estudio.
5. Tras aprobar las tomas, genera una versión acumulada y repite la comparación. En Aprendizaje se marca una pérdida por toma incluso si otra gana un acierto. En Red neuronal el informe disponible compara recuentos por clase. El indicador básico distingue glosas sin comparación y caídas observadas. La promoción de modelos queda fuera del flujo.

### Evidencia y límites

La [prueba de integración](../../apps/web/qa/visual-requests.mjs) usa Chromium a 1440 y 390 píxeles, con emulación táctil para móvil. En la primera versión hay una muestra por partición para cada glosa básica. En la segunda se introduce TURNO deliberadamente cerca de HOLA y se detecta la pérdida. Una muestra adicional de entrenamiento en la tercera versión desplaza el centro de TURNO y recupera el acierto. Se comprueba además que un cambio de 1/2 a 1/2 puede ocultar una pérdida. Estos vectores artificiales verifican el comportamiento del algoritmo y no estiman la precisión de LSB.

El ensayo ejecuta el clasificador local y MediaRecorder con un flujo de vídeo sintético. Simula el informe neuronal, el indicador de autorización de la cohorte y las respuestas de Supabase en memoria. También verifica que una cohorte marcada como sintética no pueda preparar tomas. Termina con una grabación pendiente. No ejecuta MediaPipe, PyTorch, revisión lingüística real ni escrituras remotas.

Desde `apps/web`, con esbuild, playwright-core y la ruta del ejecutable en `CHROMIUM`

```bash
node qa/neural-panel.mjs
SIGNALINK_CAPTURE=1 node qa/visual-requests.mjs
```

<a id="aclaraciones"></a>
## De la aclaración a una candidata de laboratorio

![Revisión por niveles, entrenamiento y evaluación frente a R3](figures/T-aclaraciones.svg)

En **Laboratorio → Entrenamiento → Diálogos → Revisión de aclaraciones**, R3 evalúa un [catálogo sintético](../../apps/web/src/features/model-lab/training-clarifications.json) ya agrupado por frase y pregunta. Solo aparecen solicitudes de aclaración. Los recuentos simulan frecuencia y sirven para ordenar los casos dentro de cada nivel. Cada aprobación aporta un único ejemplo al ensayo. No se recopila lo que se escribe en el campo libre ni se consulta el historial de atención.

| Prioridad de diálogo | Ejemplo | Qué revisar |
|---|---|---|
| 1 · Comunicación básica | Necesito apoyo | Distinguir ayuda de repetir una explicación |
| 2 · Trámites | Quiero cita | Distinguir turno de precio |
| 3 · Respuestas con contexto | Carnet | Revisar por separado turno y requisitos. Solo pueden exportarse juntos |

Estos niveles ordenan el trabajo de revisión y son independientes de la cobertura de señas de la cámara. La red de diálogos sigue usando ocho intenciones. El [panel](../../apps/web/src/features/model-lab/TrainingClarifications.tsx) permite elegir una etiqueta, aprobar, excluir y reabrir. «¿Cita o apoyo?» es ambigua y queda fuera. Las decisiones permanecen en la sesión de la pestaña. El archivo contiene las etiquetas aprobadas, identificadores, versión del catálogo y huella del modelo padre. El entrenador recupera los textos del catálogo local. La huella permite detectar una versión incompatible y no autentica al revisor.

### Resultado del lote simulado de seis ejemplos

El [entrenador local](../../model-lab/neural/train_clarifications.py) verifica que cada identificador sea único, corresponda a una aclaración y tenga la etiqueta de referencia. Comprueba también las colisiones con las pruebas después de normalizar y asignar el tema. Recupera los pesos de R3 y vuelve a usar los 180 ejemplos anteriores con seis ejemplos nuevos. Mantiene el umbral de 0,95 y el margen de 0,20. La candidata R4 se guarda por separado. El panel sigue ejecutando R3 y muestra el [informe de referencia](../../apps/web/src/features/model-lab/training-clarifications-report.json) como una comparación fija.

| Prueba | R3 | R4 candidata |
|---|---:|---:|
| Frases nuevas que incorporan el vocabulario añadido | 0/12 | 7/12 |
| Aclaraciones correctas ante nuevos mensajes ambiguos | 6/6 | 6/6 |
| Decisiones correctas anteriores, incluidas aclaraciones esperadas | 150/168 | 150/168 |
| Reserva anterior, incluida en las 168 | 14/24 | 14/24 |

En la reserva ambas resuelven 6 de 16 mensajes claros y piden aclaración en los ocho ambiguos. R4 pide aclaración en cinco de las doce frases nuevas. Los ejemplos comparten vocabulario y estructura, así que no permiten extrapolar un porcentaje de mejora al uso real. La prueba automatizada simula una revisión con etiquetas predefinidas. Para admitir material real harían falta consentimiento, trazabilidad de revisores, retiro de ejemplos y validación lingüística con la comunidad sorda. Este ensayo no escribe en Supabase ni entrena el modelo visual.

### Reproducir el circuito completo

Con NumPy 2.3.5, las dependencias web del ensayo de R3 y `CHROMIUM` apuntando al navegador, ejecutar desde la raíz. El directorio de destino de cada candidata debe ser nuevo.

```bash
set -e
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
OUT="$(mktemp -d)"
python3 model-lab/neural/test_clarifications.py
(cd apps/web && SIGNALINK_REVIEW_DIR="$OUT" SIGNALINK_CAPTURE=1 node qa/neural-panel.mjs)
cmp "$OUT/plan-1440.json" "$OUT/plan-390.json"
python3 model-lab/neural/train_clarifications.py "$OUT/plan-1440.json" "$OUT/candidata"
cmp "$OUT/candidata/report.json" apps/web/src/features/model-lab/training-clarifications-report.json
```

Para probar un lote parcial, sustituye el plan por el JSON descargado del panel y usa otra carpeta de salida. Compara el informe resultante por separado. La candidata nunca se promueve automáticamente, aunque el indicador de regresión sea falso.

<a id="contexto"></a>
## Diálogos R3 · Cambio de tema e incertidumbre

![Cuándo conservar el tema y cuándo aclarar](figures/S-contexto.svg)

En **Laboratorio → Entrenamiento → Diálogos**, selecciona una pregunta de turno y prueba «Costo». R2 propone un turno para un documento. R3 descarta la pregunta anterior y sugiere consultar el costo. Con «Documento» vuelve a ser relevante distinguir turno de requisitos. Con «Turno o ayuda» se pide aclaración. La pregunta previa se elige a mano. La prueba usa texto sintético en español, sin reconocimiento de señas ni cambios en la atención o en la cámara.

### Cómo se decide

1. El [entrenador](../../model-lab/neural/train_context.py) reutiliza los pesos de R2. Incorpora 36 versiones con tema neutro a los 144 ejemplos de entrenamiento. Con las etiquetas de esa partición construye un índice de significados por palabra y tema. Las listas de términos neutros y modificadores se escribieron para este vocabulario limitado.
2. El [clasificador](../../apps/web/src/features/model-lab/training-intent.ts) busca una sola palabra principal compatible con los modificadores. Si solo tiene un significado, procesa la frase como inicio. Si hay varios, requiere un tema que resuelva la ambigüedad. Si falta información, pide aclaración antes de ejecutar la red.
3. Se retiran fórmulas de cortesía en los extremos, como «por favor» y «gracias». La red de ocho intenciones debe coincidir con la etiqueta que permiten las reglas, puntuar al menos 0,95 y superar a la segunda opción por al menos 0,20. En otro caso se pide aclaración. La puntuación puede redondearse a 100 % y no representa una probabilidad calibrada.

### Qué cambió en los 24 mensajes de reserva

| Situación | R2 | R3 |
|---|---|---|
| 8 cambios de tema | 1 acierto, 1 error, 6 aclaraciones | 2 aciertos, 0 errores, 6 aclaraciones |
| 8 continuaciones | 4 aciertos, 4 aclaraciones | 4 aciertos, 4 aclaraciones |
| 8 ambiguos | 8 aclaraciones correctas | 8 aclaraciones correctas |

R3 resolvió 6 de 16 mensajes claros. Todavía pidió aclaración en 10. Los [casos de reserva](../../model-lab/neural/topic_cases.py) no repiten entradas de entrenamiento tras elegir el tema y recortar la cortesía. Aun así, comparten vocabulario y plantillas. Para medir utilidad en atención se necesitan casos independientes y consentidos, revisión con personas sordas y especialistas en LSB, y medición de errores y aclaraciones por situación.

El [informe](../../apps/web/src/features/model-lab/training-context-report.json) separa 168 decisiones en 72 mensajes conocidos, 10 cambios y 12 ambigüedades anteriores, 50 casos exploratorios y los 24 de reserva. Tras normalizar, 24 de los 72 conocidos y los 10 cambios anteriores coinciden con entradas de entrenamiento. Los 36 diálogos conocidos resueltos por R3 frente a los 28 de R2 no prueban generalización. En cada grupo, `errors` cuenta sugerencias incorrectas y `refused` cuenta aclaraciones, deseables en casos ambiguos.

### Reproducir R3

Usa las dependencias de R2 descritas abajo, define `CHROMIUM` y ejecuta desde la raíz del repositorio.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
OUT="$(mktemp -d)"
python3 model-lab/neural/train_context.py apps/web/src/features/model-lab/training-intent-r2.json "$OUT"
python3 model-lab/neural/test_context.py
python3 model-lab/neural/export_intent.py "$OUT" --context
cmp "$OUT/r3.json" apps/web/src/features/model-lab/training-intent-r3.json
cmp "$OUT/context-report.json" apps/web/src/features/model-lab/training-context-report.json
cd apps/web
SIGNALINK_CONTEXT_PARITY="$OUT/context-parity.json" SIGNALINK_CAPTURE=1 node qa/neural-panel.mjs
```

El ONNX recibe 12 identificadores por mensaje y devuelve ocho logits. Se verificaron las 114 entradas que alcanzaron la red. Las reglas de contexto, la normalización y el rechazo quedan fuera del ONNX. El panel usa directamente los pesos JSON y el navegador contrasta las 168 decisiones con Python. El ensayo web usa persistencia simulada y tamaños de escritorio y móvil emulado.

<a id="dialogos"></a>
## Diálogos · Ensayo anterior de R1 y R2

![Entrada, entrenamiento incremental y errores al cambiar de tema](figures/R-dialogos.svg)

En **Laboratorio → Entrenamiento → Diálogos**, deja «Documento» en el campo de prueba y cambia la pregunta de turno a requisitos. El [panel](../../apps/web/src/features/model-lab/TrainingDialogue.tsx) ahora compara la revisión sintética R2 con R3. El [clasificador local](../../apps/web/src/features/model-lab/training-intent.ts) usa los pesos JSON en el navegador. El mensaje de prueba permanece en el componente y no se envía al entrenador. No hay captura, publicación de modelos, uso de turnos reales ni nueva operación de Supabase. La pestaña sigue disponible aunque no haya una versión visual cargada.

### Qué aprende y qué se le proporciona

El [generador](../../model-lab/neural/intent_fixture.py) crea dos intervenciones por conversación mediante plantillas en español. Cada intervención se clasifica por separado. La segunda recibe el tema correcto de la pregunta del personal, indicado de antemano. No se infiere ese tema a partir de vídeo ni se propaga automáticamente la respuesta del primer turno. El mismo texto puede tener dos etiquetas según el contexto. La prueba de conversación exige que ambas decisiones sean correctas, cuenta la abstención como fallo en casos conocidos y mide aparte el rechazo de casos ambiguos.

El [entrenador](../../model-lab/neural/train_intent.py) usa NumPy en CPU y una red recurrente de 16 unidades con activación tanh. Codifica como máximo 11 palabras y añade el tema al final. Rellena por la izquierda hasta 12 posiciones. La tabla de entrada, la recurrencia y las salidas se entrenan con retropropagación temporal y Adam. Las dos primeras matrices y las salidas conocidas se recuperan por nombre para r2. El clasificador visual de PyTorch tiene otro contrato de entrada y conserva sus pesos. La prueba de diálogos se ejecuta con scripts locales, fuera de la cola remota.

| Revisión | Entrenamiento | Evaluación |
|---|---|---|
| r1 | 108 ejemplos, seis intenciones | 18 de 27 conversaciones correctas |
| r2 sobre las anteriores | 48 ejemplos anteriores y 36 nuevos, ocho intenciones | 22 de las mismas 27 |
| r2 completa | Misma revisión r2 | 28 de 36 conversaciones. 59 aciertos y 13 abstenciones en 72 mensajes |

La [memoria compartida](../../model-lab/neural/rehearsal.py) recibe la incertidumbre sobre validación. En este ensayo asignó ocho ejemplos por clase anterior. Se procesaron 84 ejemplos por época frente a 144 con todos los datos, un 41,7 % menos. No se midió un ahorro equivalente de tiempo, dinero o memoria RAM. La validación elige la época de menor pérdida y el umbral entre valores predefinidos, con un coste triple para errores y falsas aceptaciones. Se exige una separación de 0,20 entre las dos opciones principales. Las palabras desconocidas, negaciones y alternativas explícitas activan una aclaración. La puntuación no está calibrada.

### Por qué la revisión queda fuera de atención

- Al dar el tema correcto, r2 acertó 15 de 18 respuestas sobre documentos frente a 0 de 18 al sustituirlo por inicio. Es un diagnóstico de dependencia del contexto en plantillas. Las etiquetas sintéticas se separan por participante, conversación y secuencia completa, pero comparten vocabulario y estructura.
- En 12 casos ambiguos, r1 rechazó 11 y r2 rechazó 10. «Precio turno» y «Hola yo gracias» produjeron falsas aceptaciones en r2. La comparación marca esta regresión aunque suba el resultado global.
- Una prueba exploratoria adicional de 10 cambios de tema dio cuatro aciertos, cuatro errores y dos abstenciones. «Costo» después de una pregunta de turno se confundió con un documento. No se usaron estos casos para ajustar el umbral. Antes de una nueva evaluación, diversificar las respuestas por tema, reservar situaciones inéditas y revisar ejemplos consentidos con personas sordas y especialistas de LSB.

### Reproducir el ensayo

Desde la raíz, con NumPy 2.3.5 y para exportar ONNX 1.17.0 y ONNX Runtime 1.21.1, utiliza un directorio de salida nuevo fuera del repositorio. Define `CHROMIUM` con la ruta del navegador. La prueba web usa esbuild y playwright-core con persistencia simulada.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
OUT="$(mktemp -d)"
python3 model-lab/neural/train_intent.py "$OUT"
python3 model-lab/neural/test_intent.py
python3 model-lab/neural/export_intent.py "$OUT"
cd apps/web
SIGNALINK_INTENT_PARITY="$OUT/parity.json" SIGNALINK_CAPTURE=1 node qa/neural-panel.mjs
```

El [exportador](../../model-lab/neural/export_intent.py) verifica los logits en 72 mensajes y el orden de las clases. El ONNX recibe `ids` int64 con forma [lote, 12] y devuelve `logits` de ocho clases. La normalización, el vocabulario de r2 y el rechazo se aplican fuera del archivo. El navegador contrasta decisión y puntuación en 94 casos (72 + 12 + 10). El informe contiene huellas SHA-256 de las representaciones JSON con claves ordenadas. Para actualizar el ensayo, revisar juntos `r2.json` y `report.json` antes de reemplazar las copias `training-intent-r2.json` y `training-intent-report.json`. No se actualizan automáticamente.

## Qué puede hacer una persona revisora

En **Laboratorio → Entrenamiento → Red neuronal**, elegir una versión vigente de esquema v2 y entre 1 y 30 épocas. La versión es el número de dataset del titular. La revisión es el número de intento de entrenamiento de ese titular, incluidas las cancelaciones. El primer dataset puede llamarse v1 en la interfaz aunque su formato sea v2.

**Poner en cola** registra una solicitud. Un [proceso Python](../../model-lab/neural/worker.py) autenticado con la misma cuenta toma un trabajo. El navegador no necesita permanecer abierto. Cada invocación del proceso atiende un trabajo y termina. Si no hay proceso disponible el trabajo queda en cola. No se contrató GPU ni se instaló un servicio permanente. Usar **Actualizar trabajos** para consultar el estado y **Cancelar trabajo** si un proceso se interrumpe. Las tareas canceladas conservan su número. Una nueva ejecución crea otra revisión.

**Historial** muestra los resultados por dataset, incluidas la curva de pérdida, mejor época, métricas de prueba y F1 por clase. **Descargar ONNX** comprueba el SHA-256 calculado por PostgreSQL. **Etiquetas y métricas JSON** entrega el orden de salida, el contrato de entrada y las métricas. Conservar ambos archivos juntos. El clasificador de Atención continúa en LSB v4. Para activar un candidato se necesitan validación lingüística, calibración, aprobación y un mecanismo de reversión independiente.

## Cómo se entrena

![Red neuronal temporal y separación de datos](figures/D-red-temporal.svg)

1. El proceso lee hasta 32 muestras por petición. Comprueba identificadores, duplicados, separación de participantes y presencia de cada clase en los tres grupos. Los vídeos se quedan en el estudio. El proceso recibe datos derivados que también requieren privacidad. Trabaja con hasta 10 000 muestras y materializa los tensores en RAM.
2. [Preparación](../../model-lab/neural/train_lsb.py) interpola 30 instantes uniformes entre el inicio y el fin de cada toma, con 138 valores por instante. Sin reloj usa posiciones ordinales e informa cuántas muestras son antiguas. Esta interpolación debe realizarse antes de llamar al ONNX. Su entrada se llama `input`, float32 de forma `[1,30,138]`.
3. El grafo conserva media y desviación calculadas únicamente sobre entrenamiento. Limita los extremos a ±8 tras normalizar. Una proyección lineal de 138 a 16 y una convolución temporal de ancho 3 con ReLU conservan 30 posiciones. La media por bloques de 5 produce 96 valores. La capa final genera `logits` por clase. ONNX usa opset 17.
4. PyTorch usa dos hilos CPU, semilla 1543, lotes de hasta 32, AdamW a 0,005 y entropía cruzada. Se puede iniciar desde cero o [reutilizar pesos](#ajuste-incremental) con tasas por capa. El [análisis por centroides](incremental.md) permite planificar la grabación desde otra pestaña.
5. Cada época mide la pérdida de validación. Se elige el primer mínimo y se evalúa el grupo de prueba una vez para esa revisión. La exactitud cuenta aciertos y F1 macro pondera las clases por igual. Reservar una evaluación externa ciega antes de publicar si hay ajustes repetidos sobre el mismo conjunto.
6. ONNX Checker comprueba el formato. ONNX Runtime CPU compara cada salida de prueba con PyTorch. La exportación exige idéntica clase ganadora y diferencia absoluta máxima de 0,001 en logits. El propio entrenador reporta métricas. La base verifica forma, límites, recuentos y clases. La integridad del archivo no certifica su calidad ni la procedencia del proceso.

## Operación del proceso de entrenamiento

Desde la raíz, en Python 3.12 y Linux x86-64, estas instrucciones reproducen el entorno CPU probado. Los paquetes se aíslan de la PWA.

```sh
python3 -m venv .venv-neural
. .venv-neural/bin/activate
python -m pip install --index-url https://download.pytorch.org/whl/cpu torch==2.6.0
python -m pip install -r model-lab/neural/requirements.txt
python -m unittest discover -s model-lab/neural
```

Configurar en el entorno del proceso `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` del mismo proyecto que la PWA. Se acepta la URL HTTPS del proyecto en supabase.co. Usar una cuenta del personal con permiso de revisión. En el panel se requiere además la autorización del laboratorio. La herramienta pide correo y contraseña por consola. La automatización local admite `SIGNALINK_TRAINER_EMAIL` y `SIGNALINK_TRAINER_PASSWORD` inyectados desde un gestor de secretos. Nunca usar claves administrativas ni guardar credenciales en Git.

- Para un ensayo sintético en QA, ejecutar `python model-lab/neural/worker.py --simulation` después de poner en cola el trabajo. Se procesa solo la cuenta sintética. El resultado queda identificado como simulación.
- Para una versión autorizada y vigente de datos reales, el comando es `python model-lab/neural/worker.py`. Requiere permiso de entrenamiento explícito y un equipo aprobado para tratar estos datos. Esta vía no se probó con vídeos de participantes reales.
- Si falla o se corta la conexión, consultar **Historial** antes de reintentar. Un resultado podría haberse guardado aunque la respuesta no llegara. Los trabajos en ejecución sin proceso requieren cancelación manual. Las comprobaciones periódicas son cooperativas. Una cancelación impide que un resultado tardío se incorpore.

## Datos y versiones

La migración 20261226043155 se aplicó en Supabase QA. `studio_nn_jobs` conserva estados y métricas. `studio_nn_models` guarda por separado hasta 4 MiB de ONNX por revisión. El servidor controla el acceso por cuenta, origen, rol y vigencia del dataset. Solo se admite un trabajo activo por titular. El retiro de una versión cambia sus revisiones a retiradas y purga pesos y métricas. Una copia descargada requiere gestión propia. Para modelos mayores conviene pasar a almacenamiento privado de objetos, implementar retención y medir el costo de descarga. Esta versión no admite artefactos pesados por encima del límite.

## Evidencia y reproducción

Se entrenó con **30 secuencias artificiales y 10 identidades simuladas**. Las clases QA-A, QA-B y QA-C fueron separables por construcción. Una cuenta temporal inició sesión en Supabase QA desde el panel React aislado en Chromium. Se canceló la revisión 1 y se completó la 2. El proceso Python inició su propia sesión con esa cuenta, obtuvo los datos por API y devolvió los pesos y el informe. Las descargas en escritorio y móvil emulado coincidieron byte a byte por hash. Las sesiones se cerraron y los datos y la cuenta se eliminaron.

| Verificación | Resultado |
|---|---|
| División por persona | 18 tomas para entrenar, 6 para validar y 6 para prueba |
| Selección | Época 19 de 20 |
| Grupo de prueba | 6/6 aciertos, F1 macro 1, pérdida 1,99 × 10⁻⁸ |
| Diferencia máxima en logits | 3,81 × 10⁻⁶ |
| ONNX | 16 059 bytes · `6b02e900d04cf05e3d0ec52ea82a6e6519925b16144019571429fa21c12b8439` |
| Chromium 138 · 1440 y 390 px | Descarga de revisión 2, tres controles correctos en ONNX Runtime Web 1.30.0 mediante WASM en cada tamaño |

El ensayo incluye el componente administrativo conectado a la API real. Falta validar la PWA completa de Next.js, el flujo de grabación real, móviles físicos y latencia bajo carga. Las métricas sintéticas sirven para comprobar el recorrido técnico.

- [Prueba SQL](../../model-lab/neural/qa/check.sql) · Ejecutar como transacción completa solo en QA. Comprueba aislamiento, permisos, duplicados, cancelación y retiro.
- [Datos de prueba](../../model-lab/neural/qa/fixture.sql) · Guardar las filas del resultado en result.json. [replay.py](../../model-lab/neural/qa/replay.py) expande las 46 coordenadas repetidas por bloque sin pérdida. Desde la raíz ejecutar los comandos siguientes. La segunda transacción verifica el archivo real y revierte los datos de prueba.

```sh
python model-lab/neural/qa/replay.py expand result.json > fixture.json
python model-lab/neural/worker.py --simulation --fixture fixture.json --out salida-qa --epochs 20
python model-lab/neural/qa/replay.py render salida-qa --epochs 20 > ensayo-privado.sql
```

- [Interfaz aislada](../../apps/web/qa/neural-panel.mjs) · Desde apps/web, ejecutar `node qa/neural-panel.mjs` con Chromium, esbuild, playwright-core y las dependencias de la aplicación. Usar `SIGNALINK_NEURAL_RESULTS` para la carpeta de salida y `SIGNALINK_NEURAL_FIXTURE` para fixture.json.
- [Sesión en QA](../../apps/web/qa/neural-live.mjs) · Requiere una cuenta desechable sintética revisora, el dataset de ensayo ya preparado en su primera versión, sin trabajos previos. La preparación de la cuenta y su eliminación se gestionan aparte. Configurar las variables del proceso, `SIGNALINK_QA_URL` idéntica a la URL de Supabase, `ORT_DIST` apuntando al directorio dist de onnxruntime-web, y `CHROMIUM` al ejecutable. Ejecutar `node qa/neural-live.mjs` y arrancar el proceso de simulación al ver `READY_FOR_WORKER`. La opción `SIGNALINK_READ_ONLY=1` permite volver a verificar descargas. La prueba no crea usuarios ni limpia el proyecto por sí sola.

## Ajuste incremental

![Actualización de pesos desde el ONNX de origen](figures/E-pesos.svg)

1. En **Red neuronal** abre un dataset más reciente. **Pesos iniciales** permite comenzar desde cero o elegir entre las últimas 100 revisiones completadas de versiones anteriores de la misma arquitectura, cuenta y modo. La opción de origen se vuelve a validar al poner el trabajo en cola. Si el dataset está ocupado, actualiza y reintenta.
2. La [cola incremental](../../supabase/migrations/20261226053411_signalink_training_incremental_weights.sql) exige la misma extracción y muestreo. La versión nueva conserva cada toma anterior con su huella, glosa, persona, partición y revisión. Debe añadir al menos una toma de entrenamiento. Una persona no puede aparecer en grupos diferentes. Para corregir una etiqueta que invalida el origen, crea una base nueva con datos vigentes.
3. El trabajador consulta el informe y descarga el ONNX de origen. Verifica identidad, revisión, SHA-256, arquitectura, dimensiones y valores finitos. Lee ocho tensores float32 del formato exportado por este entrenador. No ejecuta el grafo recibido. Reutiliza normalización, proyección y convolución. Alinea la capa de salida por glosa normalizada, incluso si la nueva clase cambia el orden alfabético. Inicializa solo las filas adicionales. Un exportador que cambie los nombres o formatos de los tensores requiere una adaptación comprobada.
4. Se reinicia AdamW. La proyección y convolución se ajustan a 0,001 y el clasificador a 0,005. Por defecto se vuelven a presentar todas las tomas autorizadas de entrenamiento, incluidas las originales. Se puede limitar el histórico con la [memoria representativa](#memoria-representativa). Esto reduce el riesgo de olvido y mantiene el costo por época proporcional al volumen acumulado. Medir duración y calidad contra una ejecución desde cero antes de atribuirle ahorro. Un cambio importante del extractor o la distribución puede exigir recalcular la normalización desde una base nueva.
5. La [validación SQL](../../supabase/migrations/20261226053733_signalink_training_incremental_guard.sql) comprueba los recuentos por glosa, exactitud, alertas e identidad de la revisión de origen. El informe conserva su revisión y SHA-256. El servidor carece de las predicciones individuales para recalcular el F1. Si se retira la versión de origen se retiran las revisiones derivadas y se eliminan sus artefactos del servidor. Conservar un inventario privado de las copias descargadas.

### Lectura de la comparación

![Ejemplo de una regresión con exactitud estable](figures/F-regresiones.svg)

Se evalúan ambos modelos sobre **las mismas tomas del conjunto de prueba actual cuya glosa ya existía**. Pueden incluir nuevos participantes, así que la métrica de la base recalculada puede diferir de su informe histórico. Si la candidata predice una glosa nueva sobre una antigua, pierde ese acierto. F1 macro da igual peso a cada clase conocida. El panel separa las clases nuevas y muestra además los resultados globales de la candidata con todas sus clases.

Una caída en exactitud, F1 macro o el recuento de aciertos de una sola seña activa la alerta. Una mejora en otra seña no la anula. Es una señal de revisión sensible al tamaño de muestra. Verificar especialmente las confusiones, las variantes regionales y los errores de alto costo. Repetir decisiones sobre el mismo grupo de prueba puede sesgarlo. Reservar un grupo externo de signantes para decidir sobre una publicación.

### Ensayo incremental en Supabase QA

La cuenta temporal del ensayo incremental comenzó con el historial vacío. El panel React aislado creó los dos trabajos y el proceso de CPU se autenticó por separado. Se prepararon dos versiones sintéticas en SQL con la misma partición de diez identidades. Se usaron características artificiales, sin subir vídeo. Las cifras comprueban integración, sin estimar precisión de LSB.

| Indicador | r1 · desde cero | r2 · desde r1 |
|---|---:|---:|
| Tomas de entrenamiento / validación / prueba | 18 / 6 / 6 | 24 / 8 / 8 |
| Épocas ejecutadas | 20 | 12 |
| Aciertos QA-A, B y C | 6/6 | 6/6 |
| F1 macro en esas tres clases | 1 | 1 |
| Aciertos QA-D | Sin referencia | 2/2 |
| Diferencia máxima ONNX frente a PyTorch | 3,81 × 10⁻⁶ | 5,72 × 10⁻⁶ |
| Tamaño ONNX | 16 059 bytes | 16 448 bytes |

El ONNX r2 tiene SHA-256 `0108ca98c3caf060358a6286ede1faa1a7c26f361f7c84eea778b4be0e5f1181`. Chromium a 1440 y 390 px táctiles descargó y ejecutó ambas revisiones con ONNX Runtime Web mediante WASM. Los controles A–C y A–D dieron las etiquetas esperadas. En otra prueba se provocó una pérdida compensada por una mejora para verificar la alarma. No se desplegó el panel en producción.

### Reproducción del ensayo

Ejecutar [incremental_check.sql](../../model-lab/neural/qa/incremental_check.sql) en QA como transacción completa para probar permisos, informes incompatibles, cancelación, regresiones y retiro de descendientes. Ejecutar [incremental_fixture.sql](../../model-lab/neural/qa/incremental_fixture.sql) en QA y guardar el resultado JSON como `result.json`. Ambas transacciones revierten sus cambios. Desde la raíz y con las dependencias instaladas, ejecutar

```sh
python model-lab/neural/qa/incremental_replay.py expand result.json entrada
python model-lab/neural/worker.py --simulation --fixture entrada/v1.json --epochs 20 --out r1
python model-lab/neural/worker.py --simulation --fixture entrada/v2.json --epochs 12 --parent r1 --out r2
python model-lab/neural/qa/incremental_replay.py render r1 r2 > ensayo-incremental-privado.sql
```

Ejecutar el SQL generado completo solo en QA. No guardar ese archivo en Git. Para la prueba web configurar la cuenta desechable con ambas versiones sintéticas y sin historial, siguiendo las variables del ensayo de sesión anterior. Desde apps/web usar `SIGNALINK_INCREMENTAL=1 node qa/neural-live.mjs`. Ejecutar el trabajador con `--simulation` al recibir cada uno de los dos avisos `READY_FOR_WORKER`. Verificar los cierres de sesión y eliminar la cuenta y sus datos al terminar.

## Memoria representativa

![Selección por persona y región](figures/G-memoria.svg)

En **Red neuronal** elige un origen en **Pesos iniciales**. En **Tomas anteriores** puedes conservar el histórico completo o elegir la memoria y definir **Presupuesto por seña** entre 1 y 64. El modo completo sigue siendo el predeterminado. El número fija el presupuesto histórico total. Con diagnóstico de validación del modelo base se [redistribuye según dificultad](#aprendizaje-activo-y-memoria-adaptativa). Sin ese diagnóstico se aplica como tope uniforme por seña. Los datos retirados dejan de estar disponibles.

El [selector](../../model-lab/neural/rehearsal.py) reconstruye la memoria con los resúmenes autorizados de ambas versiones. Dentro de cada seña selecciona primero a la persona con menos apariciones en la memoria de esa seña, luego la región menos representada y por último el menor SHA-256. Esta regla estable es una aproximación a la diversidad demográfica. Puede omitir variantes de movimiento, expresiones o personas cuando el límite es bajo. La selección se calcula de nuevo en cada revisión y una toma omitida puede volver a entrar. No se guarda otra colección de vectores.

Se conservan todas las tomas nuevas, incluso las que corresponden a señas conocidas, y todas las de validación y prueba. La [lectura selectiva](../../supabase/migrations/20261226141933_signalink_training_replay.sql) devuelve hasta 32 secuencias por llamada. Mantiene el orden solicitado y comprueba cuenta, trabajo en ejecución, vigencia, fuentes y autorización de cada toma. La base verifica las cantidades declaradas. La huella del conjunto de entrenamiento es una declaración del trabajador. El servidor no observa cada actualización de pesos.

El JSON conserva en `train` el total disponible. `replay.used` cuenta las tomas realmente utilizadas en cada época. `selection_sha256` identifica el conjunto ordenado de hashes de esas tomas y `dataset_sha256` resume el contenido leído, incluidos validación y prueba. La tarjeta del panel mide las épocas, validación y copia del mejor estado. Excluye las consultas de estado anteriores a cada época, la lectura, la preparación y la exportación.

### Resultados en CPU con memoria fija

![Comparación del tiempo y la memoria de las tres estrategias](figures/H-recursos.svg)

| Mediana de tres ejecuciones | Desde cero | Pesos y todos los datos | Pesos y memoria |
|---|---:|---:|---:|
| Tiempo local total | 2,093 s | 1,967 s | 0,622 s |
| Tiempo de CPU acumulado | 3,557 s | 3,321 s | 1,051 s |
| Máximo residente del proceso | 382,9 MiB | 382,9 MiB | 336,0 MiB |
| Tensor de entrenamiento | 29,06 MiB | 29,06 MiB | 5,81 MiB |
| Secuencias leídas | 2 040 | 2 040 | 568 |
| Pasos de optimización | 696 | 696 | 144 |
| Exactitud y F1 macro sintéticos | 1 y 1 | 1 y 1 | 1 y 1 |

Con 16 ejemplos anteriores por seña, el tiempo local bajó un **70,3 %** frente a empezar de cero y un **68,4 %** frente a usar pesos con todos los datos. La CPU acumulada bajó un 70,5 % y el pico residente un 12,2 % frente a empezar de cero. El tensor de entrenamiento se redujo un 80 %. El proceso también usa memoria para PyTorch, ONNX, el optimizador y las muestras reservadas. Se solicitaron 72,2 % menos secuencias. Los metadatos y las llamadas tienen su propio costo. No se midieron bytes reales de red, latencia de Supabase ni costos monetarios.

**Método.** Linux x86-64, Python 3.12, PyTorch 2.6.0 CPU, dos hilos, lotes de 32 y 12 épocas. El [ensayo](../../model-lab/neural/benchmark_replay.py) alterna el orden de las tres estrategias en tres rondas con procesos independientes. Cada proceso realiza un calentamiento corto y descarta sus pesos. La medición incluye selección, carga de los pesos cuando procede, generación local de características, preparación, entrenamiento, evaluación y exportación verificada. Excluye el arranque, el calentamiento y la creación única de la base. El pico VmHWM abarca toda la vida del proceso, incluido el calentamiento. [Resultados de cada ejecución](replay-benchmark.json).

Las diez clases artificiales son fáciles de separar. Todos los métodos acertaron las 100 pruebas. Esta prueba mide costo computacional y comprueba el funcionamiento del flujo. Para decidir el límite real, medir con participantes independientes, diferentes regiones y clases difíciles. Elegir el límite en validación y reservar una prueba externa. Una regresión por seña requiere inspección aunque mejore el promedio.

### Reproducir de forma aislada

Con las dependencias del entrenador y desde la raíz, usar directorios de salida nuevos. La última orden utiliza las versiones sintéticas del ensayo incremental anterior y su modelo r1.

```sh
python -m unittest discover -s model-lab/neural
OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=2 python model-lab/neural/benchmark_replay.py medicion
python model-lab/neural/worker.py --simulation --fixture entrada/v2.json --previous-fixture entrada/v1.json --parent r1 --epochs 12 --replay-limit 2 --out memoria
```

El caso pequeño emplea 6 de las 18 tomas históricas y las 6 nuevas. El grupo de prueba conserva sus 8 secuencias. Los dos modos hacen un solo paso por época porque caben en un lote. No extrapolar el ahorro del ensayo grande a esa escala.

## Aprendizaje activo y memoria adaptativa

![Flujo de selección, revisión y ajuste](figures/I-activo.svg)

1. **Entrenamiento → Red neuronal → Prioridades de grabación.** El [trabajador](../../model-lab/neural/train_lsb.py) evalúa la mejor época sobre validación. Para cada glosa calcula `0,65 × tasa de error + 0,35 × duda media`. La duda es uno menos la diferencia entre las dos mayores probabilidades softmax. Registra también la confusión más frecuente. Los coeficientes son una decisión experimental. El porcentaje expresa prioridad, sin calibración como probabilidad de error. Un indicador basado en dos ejemplos puede ser inestable.
2. **Descargar plan JSON.** El [panel](../../apps/web/src/features/model-lab/TrainingNeural.tsx) identifica la revisión y su SHA-256. Muestra cinco prioridades y permite ampliar la lista. Para más de 64 clases, el informe detalla las 20 primeras y mantiene el vector completo de prioridades alineado a las etiquetas para el trabajador. El desglosado de memoria muestra en ese caso hasta 20 cambios. Los diagnósticos voluminosos siguen sujetos al máximo de 128 KiB de la cola.
3. **Revisión → Priorizar esta página.** El [selector](../../apps/web/src/features/model-lab/active-review.ts) verifica el último informe compatible de la cuenta y el modo, y consulta el resumen de su versión. Considera tomas sin decisión, con consentimiento y control de calidad vigente, de personas ya conocidas de entrenamiento. Usa la propuesta de grabación solo si históricamente corresponde a una única glosa en entrenamiento. Ordena por prioridad, tasa de error, menor cantidad de personas y orden de llegada. Las demás tomas permanecen accesibles para revisión ordinaria. La prioridad se asigna por grupo dentro de una página de hasta 100 tomas. No se puntúa el vídeo individual ni se cambia su etiqueta automáticamente. Alternar con el orden original para incluir otras variantes y personas nuevas.
4. **Revisión lingüística y nueva versión.** Una persona decide la glosa y el permiso de entrenamiento. La nueva versión congelada conserva las particiones. Las tomas de prueba se usan únicamente para la comparación final de cada revisión. Evitar decidir parámetros tras examinar repetidamente la prueba.
5. **Pesos iniciales → Tomas anteriores → Memoria representativa.** Se conserva el presupuesto histórico de la política fija, la suma del mínimo entre disponibilidad y presupuesto por seña. El [reparto](../../model-lab/neural/rehearsal.py) comienza con una plaza por glosa y asigna cada plaza restante a la de mayor valor de `(1 + 4 × prioridad) / (plazas asignadas + 1)`, con desempate por glosa. El tope efectivo es el menor entre 64 y la disponibilidad. Se respeta la diversidad de personas y regiones dentro de cada clase. Se incluyen todas las tomas nuevas. Con una base antigua sin diagnóstico se mantiene el reparto fijo. Ante prioridades inválidas el trabajador rechaza la operación.
6. **Historial.** El registro conserva las políticas `validation/v1` y `adaptive/v1`, el reparto y la huella. La base de datos valida el total, la vigencia, el origen y los permisos. El trabajador calcula y verifica el reparto. El contrato actual de Supabase permite esos campos sin otra migración. Actualizar el trabajador y el panel juntos para que el historial refleje la política aplicada.

### Medición con presupuesto constante

![Comparación de cuatro políticas con el mismo presupuesto](figures/J-comparacion.svg)

El [experimento](../../model-lab/neural/benchmark_active.py) compara las cuatro combinaciones con seis semillas emparejadas. Cada ensayo genera seis clases artificiales y dos de ellas se superponen. Hay 32 tomas de entrenamiento por clase, 12 de validación y 30 de prueba. El conjunto de solicitudes contiene 12 tomas por propuesta, con personas conocidas de entrenamiento y una sola glosa por propuesta. La revisión simulada confirma todas las etiquetas solicitadas. La regla priorizada ordena las propuestas por el diagnóstico de la base. La cobertura y el soporte son iguales. Se eligen 24 solicitudes y se recuperan 48 tomas históricas, con 36 pasos de optimización en 12 épocas para cada método.

| Selección de tomas nuevas | Memoria | Aciertos | Exactitud | F1 macro | Ensayos con alerta |
|---|---|---:|---:|---:|---:|
| Azar | Fija | 980/1 080 | 90,74 % | 0,9069 | 5/6 |
| Prioridad | Fija | 985/1 080 | 91,20 % | 0,9111 | 4/6 |
| Azar | Adaptativa | 986/1 080 | 91,30 % | 0,9129 | 4/6 |
| Prioridad | Adaptativa | 989/1 080 | 91,57 % | 0,9148 | 4/6 |

La combinación mejoró 0,83 puntos porcentuales en promedio frente al azar con memoria fija. En las dos clases de mayor dificultad pasó de 260 a 269 aciertos sobre 360, una mejora de 2,50 puntos. Ganó dos ensayos, empató tres y perdió uno. Persistieron caídas frente a la base en cuatro ensayos. El método de prioridad concentró las 144 solicitudes en las dos clases difíciles, frente a 48 al azar. Esta concentración puede reducir la exploración de señas menos frecuentes. La evidencia es sintética y no demuestra significación estadística ni desempeño real de LSB.

[Resultados por semilla](active-benchmark.json). La mediana local por actualización fue 173 ms para azar y memoria fija y 169 ms para la combinación. El intervalo incluye seleccionar y entrenar después de generar las secuencias. No se midieron tiempo humano, red, consumo eléctrico ni costos. El ahorro de la comparación histórica contra entrenar desde cero es un experimento separado.

### Verificaciones y reproducción

Desde la raíz, con las dependencias del entrenador y un directorio de salida nuevo, ejecutar

```sh
python -m unittest discover -s model-lab/neural
python model-lab/neural/benchmark_active.py medicion-activa.json
```

El [ensayo transaccional](../../model-lab/neural/qa/test_flow.py) conserva las etiquetas e introduce dos ejemplos de validación A con patrón B. La consulta de entrada y la verificación de salida se ejecutan completas en QA con reversión. Se comprobaron el aislamiento entre dos cuentas sintéticas, siete informes rechazados, 28 secuencias leídas, reparto A/B/C de 3/1/2 y recuperación de ambos ONNX. Ninguna sesión de usuario real participó. El ensayo no publica modelos.

Para reproducirlo en un entorno de QA aislado autorizado, generar la entrada con `python model-lab/neural/qa/test_flow.py fixture` y guardar la respuesta JSON como `result.json`. En una carpeta vacía de pruebas usar los siguientes comandos, ajustando la ruta del repositorio.

```sh
python "$REPO/model-lab/neural/qa/incremental_replay.py" expand result.json input
python "$REPO/model-lab/neural/worker.py" --simulation --fixture input/v1.json --epochs 20 --out r1
python "$REPO/model-lab/neural/worker.py" --simulation --fixture input/v2.json --previous-fixture input/v1.json --parent r1 --replay-limit 2 --epochs 12 --out r2
python "$REPO/model-lab/neural/qa/test_flow.py" render r1 r2 > ensayo-privado.sql
```

Ejecutar la transacción completa en QA aislada y mantener el archivo generado fuera de Git. Para las pruebas de componentes en Chromium, configurar `CHROMIUM` y ejecutar desde apps/web los scripts `node qa/active-review.mjs`, `node qa/neural-panel.mjs` y `node qa/neural-active-wasm.mjs`. El último requiere `SIGNALINK_ACTIVE_DIR` apuntando a la carpeta con input, r1 y r2, y `ORT_DIST` al directorio dist de ONNX Runtime Web. Usa las métricas y modelos de PyTorch con un cliente de datos local. La emulación táctil de 390 px y el escritorio de 1440 px no cubren un dispositivo físico ni el inicio de sesión de la PWA completa.

## Rendimiento en el navegador

![Flujo de destilación, calibración y evaluación](figures/K-destilacion.svg)

### Cómo probar una versión

1. En **Laboratorio → Datasets**, exportar una versión vigente con esquema v2. Conservar en almacenamiento privado el JSON, las muestras y los pesos derivados. Confirmar autorización y eliminación de copias cuando corresponda.
2. Con el entorno CPU descrito arriba, ejecutar `python model-lab/neural/distill.py dataset.json ensayo --epochs 12`. La carpeta de salida debe ser nueva. Por defecto solo admite simulación. Para datos reales se requiere además `--allow-authorized`, permiso vigente y `trainingAllowed` verdadero. Es un proceso local independiente de la cola de entrenamiento. Tras exportar, el proceso local no puede detectar retiros por sí mismo.
3. En **Entrenamiento → Rendimiento**, elegir esa versión e importar juntos `comparison.json` y los cinco ONNX generados. Usar únicamente pesos propios o de procedencia verificada. La huella comprueba integridad relativa al manifiesto. No es una firma de autor. La PWA compara versión, modo, clases, SHA-256 de cada archivo y huella de las identidades y particiones. Verifica las páginas contra los metadatos y consulta la vigencia antes de mostrar y descargar el informe.
4. Pulsar **Evaluar en este equipo**. Las lecturas usan el cliente habitual del estudio, con páginas de 32 tomas. Solo las secuencias de prueba se conservan en un buffer temporal. Límite de 2 048 secuencias de prueba, 4 MiB por modelo y 180 segundos. El [worker](../../apps/web/public/distillation-worker-v1.mjs) procesa modelos en serie, libera las sesiones y termina al salir o cancelar. No envía pesos ni resultados al servidor. Los datos de la versión requieren conexión.
5. Revisar las caídas por clase y discrepancias con Python, descargar el informe JSON y decidir si corresponde una prueba externa. Cada tarjeta usa un comparador explícito. Se contrasta el compacto directo con el maestro, el destilado con el directo y cada INT8 con su FP32. Las alertas comparan aciertos por clase. El informe contiene etiquetas y métricas agregadas. No se registra ni promueve un modelo automáticamente.

### Qué cambia en cada red

El [entrenador experimental](../../model-lab/neural/distill.py) compara un maestro de 64 canales y dos convoluciones temporales con dos redes de 16 canales y una convolución. Cada modelo calcula normalización solo con entrenamiento. El control y el estudiante comparten inicialización y orden de lotes. AdamW usa 0,003, semilla 1543, lotes de hasta 32 y la primera época de menor pérdida de validación. El control usa entropía cruzada. El estudiante combina 40 % de entropía cruzada y 60 % de divergencia KL entre maestro y estudiante con temperatura 3 y multiplicador 9. Un maestro débil puede transmitir errores.

El exportador compara logits de PyTorch y ONNX en validación. Genera copias cuantizadas de ambos compactos mediante QDQ estático firmado por canal para Conv, Gemm y MatMul. Usa hasta 512 secuencias de entrenamiento rotando entre clases y conserva entrada y salida float32. Verifica el grafo y al menos tres matrices INT8. Las etiquetas de prueba quedan fuera de la selección de época y de la calibración. El tiempo de inferencia incluye copia de entrada, ejecución, elección de clase y liberación de salida.

### Qué se midió

![Tamaño, aciertos, latencia y consumo en Chromium](figures/L-medicion.svg)

[Resultados por conjunto y proceso](distillation.json). Tras el piloto con semillas 120–125 se añadió la copia INT8 del control. El informe usa seis conjuntos nuevos, semillas 126–131. Cada uno contiene seis clases artificiales, dos con señales parecidas, 192 secuencias de entrenamiento, 72 de validación y 180 de prueba. Son vectores generados con ruido y grupos de identidad separados. La exactitud se calcula sobre 1 080 predicciones por modelo. F1 macro se promedia entre conjuntos. No se ha estimado precisión de LSB ni se ha comparado con el Transformer de atención.

El compacto directo acertó 956 veces frente a 929 del destilado FP32. Cuantizar el directo ahorró 5 027 bytes (29,2 %) y cambió nueve predicciones, seis a favor y tres en contra. El resultado neto de tres aciertos más equivale a 0,28 puntos porcentuales. En tres conjuntos la clase QA-1 empeoró. Esta diferencia no sustenta una mejora general de calidad. La reducción de pesos tampoco cambia la descarga del runtime compartido.

**Medición de rendimiento.** Chromium 138 en Linux, ONNX Runtime Web 1.30.0, WASM con un hilo. El componente React se probó con lecturas simuladas del contrato de Supabase, a 1440 y 390 px con emulación táctil. En la semilla 126 hubo coincidencia con Python en aciertos por clase, F1, cambios y alertas. Se probaron manifiesto de otra versión, archivo alterado, cancelación y retiro antes de descargar. Las capturas representan una ejecución del panel. Los tiempos de la figura proceden de ensayos aislados.

En dos ejecuciones de tres rondas con orden rotado, cada modelo inició un proceso de renderizado nuevo. Se usaron los mismos 180 ejemplos de la semilla 126, 20 llamadas de calentamiento adicionales y 40 series de 32 llamadas. P50 y P95 se calculan sobre las 40 medias por llamada de cada proceso. La figura toma la mediana de los seis valores de cada métrica. La CPU del proceso se mide desde el inicio del worker hasta el resultado de 1 480 inferencias, incluido el arranque de WASM. El pico RSS se muestrea cada 5 ms y comprende todo el proceso. Las pequeñas diferencias de memoria y los tiempos variables en una máquina compartida deben interpretarse con cautela. Las mediciones excluyen MediaPipe, la cámara y el avatar.

**Decisión de QA.** Priorizar el compacto FP32 como control en teléfonos físicos. Medir calentamiento, consumo, cuadros perdidos y errores por seña con participantes independientes y revisión lingüística antes de cualquier cambio en atención. El clasificador actual sigue intacto.

### Reproducir el ensayo sintético

Con el entorno Python del entrenador, dependencias web, esbuild y playwright-core disponibles para Node, y la ruta de Chromium en `CHROMIUM`, ejecutar desde la raíz en Linux. Reservar una carpeta nueva fuera del repositorio. La lectura del RSS depende de procfs. Sin `SIGNALINK_RESOURCES` solo se prueba la interfaz.

```sh
export SIGNALINK_DISTILL_DIR="$HOME/ensayo-signalink-01"
python -m unittest discover -s model-lab/neural
python model-lab/neural/benchmark_distill.py "$SIGNALINK_DISTILL_DIR"
export SIGNALINK_RESOURCES=1 SIGNALINK_CAPTURE=1
(
  cd apps/web
  node scripts/copy-onnxruntime-wasm.mjs
  node qa/distillation.mjs
  cp "$SIGNALINK_DISTILL_DIR/browser.json" "$SIGNALINK_DISTILL_DIR/first.json"
  node qa/distillation.mjs
)
python model-lab/neural/summarize_distill.py "$SIGNALINK_DISTILL_DIR" \
  --previous "$SIGNALINK_DISTILL_DIR/first.json" > "$SIGNALINK_DISTILL_DIR/medicion.json"
```

El generador crea los cinco modelos por semilla, sus manifiestos y los datos auxiliares de la semilla 126. La prueba crea dos capturas y el informe de navegador. Para actualizar la figura, revisar los resultados, sustituir el JSON agregado de arquitectura y regenerar con `python docs/architecture/render.py`. No agregar a Git las exportaciones ni los pesos.
