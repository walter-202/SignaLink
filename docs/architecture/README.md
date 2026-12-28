# SignaLink · Arquitectura y decisiones de la PWA

**La Voz de tus Manos · Rama de QA** · [Aplicación](../../apps/web/README.md) · [Preparar QA](operacion.md) · [Evaluador independiente](../../model-lab/README.md)

**[Manual de usuario](../manual-usuario.md)** · **[Guion de pruebas por rol](../qa/recorrido-roles.md)**

**[Anexo AH · Movimiento del saludo y rostro](figures/AH-saludo.svg)** · [Muestreo del visor](../../apps/web/qa/avatar-sequence.mjs) · [Prueba con cuenta de QA](../../apps/web/qa/citizen-live.mjs)

**[Anexo AG · Ventanilla y saludo accesible](figures/AG-ventanilla.svg)** · [Recorrido de la respuesta](../../apps/web/qa/citizen-flow.mjs) · [Movimiento del saludo](../../apps/web/qa/avatar-playback.mjs)

**[Anexo AF · Sistema de diseño institucional](figures/AF-diseno.svg)** · [Controles y responsabilidades](interfaz.md#diseno) · [Prueba visual](../../apps/web/qa/enterprise-design.mjs)

**[Anexo AE · Cámara, entrenamiento y lecturas por pantalla](figures/AE-modulos.svg)** · [Decisiones y medición](interfaz.md#modulos) · [Ensayo de cancelación](../../apps/web/qa/camera-lifecycle.mjs)

**[Anexo AD · Arquitectura de la interfaz](interfaz.md)** · [Diagrama de responsabilidades](figures/AD-interfaz.svg) · [Prueba de dominio](../../apps/web/qa/enterprise-domain.mjs) · [Medición local](../../apps/web/qa/enterprise-perf.mjs)

**[Anexo AC · Organización y atención por sucursal](../manual-usuario.md#institucion)** · [Diagrama](figures/AC-institucion.svg) · [Recorrido de 32 pasos](../qa/recorrido-roles.md#empresa)

`/inicio` carga la afiliación mediante `enterprise_qa`. El menú filtra por rol y el servidor verifica la identidad, la afiliación activa y el alcance. Cada alta de atención toma la organización y la sucursal de la cuenta. Los permisos previos por propietario permanecen vigentes. Los cambios administrativos comparan la revisión bajo bloqueo. Las solicitudes usan un índice único parcial por caso y tipo. Los eventos guardan la acción y el actor. Solo se entregan resúmenes acotados sin notas ni mensajes de terceros. El laboratorio mantiene sus permisos independientes.

**[Anexo AB · De una toma al ONNX y su retiro](../qa/recorrido-roles.md#trazabilidad)** · [Diagrama](figures/AB-trazabilidad.svg) · [Prueba reproducible](../../apps/web/qa/recording-lifecycle.mjs)

**[Anexo AA · Ventanilla y servidor privado](adr/ADR-003-ventanilla.md)** · [Diagrama](figures/AA-ventanilla.svg) · [Operación del servicio](../../services/inference/README.md)

**[Anexo Z · Revisión entre cuentas](#colaboracion)** · [Diagrama](figures/Z-colaboracion.svg)

**[Anexo Y · Recorridos y permisos](../manual-usuario.md#acceso)** · [Diagrama](figures/Y-recorridos.svg)

**[Anexo X · Distribución y dispositivos](entrenador.md#distribucion)** · [Diagrama](figures/X-distribucion.svg)

**[Anexo W · Promoción y reversión](entrenador.md#registro)** · [Diagrama](figures/W-registro.svg)

**[Anexo V · Banco de evaluación LSB](entrenador.md#banco)** · [Diagrama](figures/V-banco.svg)

**[Anexo U · Refuerzo de señas visuales](entrenador.md#refuerzo)** · [Diagrama](figures/U-refuerzo.svg)

**[Anexo T · Revisión de aclaraciones](entrenador.md#aclaraciones)** · [Diagrama](figures/T-aclaraciones.svg)

**[Anexo S · Cambios de tema](entrenador.md#contexto)** · [Diagrama](figures/S-contexto.svg)

**[Anexo R · Red temporal de diálogos](entrenador.md#dialogos)** · [Diagrama](figures/R-dialogos.svg)

**[Anexo Q · Intenciones y contexto](#intenciones)** · [Diagrama](figures/Q-intenciones.svg)

**[Anexo P · Piloto de entrenamiento](#piloto-turno)** · [Diagrama](figures/P-piloto.svg)

**[Anexo O · Solicitud de turno](#turno)** · [Diagrama](figures/O-turno.svg)

**[Anexo N · Catálogo de atención](#catalogo-atencion)** · [Recorrido de ida y vuelta](figures/N-atencion-lsb.svg)

**[Anexo M · Selección automática por nivel](#niveles)** · [Diagrama](figures/M-niveles.svg)

**[Anexos K y L · Rendimiento en el navegador](entrenador.md#rendimiento-en-el-navegador)** · [Destilación e INT8](figures/K-destilacion.svg) · [Medición](figures/L-medicion.svg)

**[Anexos I y J · Aprendizaje activo y memoria adaptativa](entrenador.md#aprendizaje-activo-y-memoria-adaptativa)** · [Flujo](figures/I-activo.svg) · [Comparación](figures/J-comparacion.svg)

**[Anexos G y H · Memoria representativa](entrenador.md#memoria-representativa)** · [Selección](figures/G-memoria.svg) · [Tiempos y memoria](figures/H-recursos.svg)

**[Anexos E y F · Ajuste incremental](entrenador.md#ajuste-incremental)** · [Reutilización de pesos](figures/E-pesos.svg) · [Regresiones por seña](figures/F-regresiones.svg)

**[Anexos C y D · Entrenador PyTorch y métricas](entrenador.md)** · [Cola y exportación](figures/C-entrenador.svg) · [Red temporal](figures/D-red-temporal.svg)

**[Anexo B · Prioridades de grabación y retrocesos](incremental.md#aprendizaje--qué-grabar-a-continuación)** · [Diagrama de aprendizaje](figures/B-aprendizaje.svg)

**[Anexo A · Cómo preparar el aprendizaje incremental](incremental.md)** · [Diagrama](figures/A-incremental.svg)

La pregunta clave para revisar el sistema es **qué sale del dispositivo y en qué momento**. En una atención, el personal envía texto confirmado. En el estudio, un operador autorizado puede registrar una toma de video para revisión y luego generar un dataset. La atención no alimenta automáticamente el estudio.

| Si quieres revisar… | Empieza aquí |
|---|---|
| Privacidad, navegación y modo sin conexión | [1. Sistema](#sistema) |
| Batería, cámara y puntos de las manos | [2. Entrada](#entrada) |
| Dimensiones y costo de la red LSB | [3. Transformer](#modelo) |
| Confirmación, avatar y ediciones simultáneas | [4. Atención](#atencion) |
| Grabaciones, permisos, etiquetas y retiro | [5. Estudio](#estudio) |
| Cobertura, métricas y prioridades de inversión | [6. Evaluación](#evaluacion) |

<a id="sistema"></a>
## 1. Sistema y fronteras de datos

![Acceso, atención y estudio con sus destinos de datos](figures/01-sistema.svg)

| Superficie | Trabajo del dispositivo | Servicios y datos que salen |
|---|---|---|
| `/login` y espacio privado | Next.js y React muestran la interfaz. El cliente de Supabase y el servidor coordinan la sesión con cookies. | Supabase Auth autentica al personal. El [proxy](../../apps/web/src/proxy.ts) llama a `getClaims()`. El [layout](../../apps/web/src/app/%28workspace%29/layout.tsx) comprueba también `staff_access.is_active`. |
| `/atender` | Vídeo en memoria, extracción, clasificación, texto editable y avatar bajo demanda. | Trámite, mensajes confirmados y notas a Postgres. El dictado opcional usa Web Speech API y puede depender del proveedor del navegador. |
| `/historial` | Filtros, detalle, revisión de notas y reapertura de una atención completada. | Consultas por titular bajo políticas de seguridad por fila (RLS). |
| `/avatar-lab` | Visor técnico de GLB. Puede reproducir clips precargados. | Descargas de recursos del modelo. Es una página pública separada del laboratorio administrativo. |
| `/laboratorio` | Comparador de referencias, planificación, grabación, revisión, datasets y panel. | El servidor comprueba además `SIGNALINK_LAB_ADMIN_IDS`. La membresía habilita el estudio. Storage guarda video privado y Postgres guarda etiquetas, características, decisiones, revisiones y ONNX. Un proceso Python del revisor lee secuencias autorizadas y devuelve los modelos a Supabase. |
| `POST /api/laboratorio/inferencia` | El revisor pulsa **Accesos y recursos → Probar servidor**. La petición va vacía. | Next.js valida al usuario y genera una ventana sintética. El servicio privado ejecuta ONNX. Se muestran identificador, clases y tiempos. |

### Ventanilla en una institución pública o privada

![La persona elige un canal, el personal verifica y el Laboratorio prueba un servidor aislado](figures/AA-ventanilla.svg)

El personal conduce el trámite. La persona atendida puede usar la misma pantalla bajo supervisión sin iniciar sesión. Las opciones **Atención** y **Historial** cubren la conversación y el seguimiento. **Laboratorio** agrupa Estudio lingüístico, Inteligencia artificial y Administración según los permisos. Esta última vista consulta accesos y recursos, sin modificar roles. [Decisión y condiciones para ampliar el servicio](adr/ADR-003-ventanilla.md).

**Autorización.** Ocultar el enlace en React no protege registros. Las políticas y funciones SQL comprueban identidad y membresía. La lista de administradores es una restricción de la aplicación. Para revocar el acceso de datos también hay que desactivar la cuenta de personal o los permisos correspondientes. Cada revisor trabaja con sus versiones. Para aprobar una toma hace falta una cuenta diferente con permiso de revisión. El código de esa cuenta sirve para dirigir la tarea. La pertenencia a la misma cohorte de QA no certifica la identidad ni la competencia lingüística.

**PWA.** El [manifiesto](../../apps/web/public/manifest.webmanifest) y [PwaRuntime](../../apps/web/src/components/Pwa.tsx) habilitan instalación según soporte del navegador. El [service worker](../../apps/web/public/sw.js) guarda la página de desconexión, iconos y recursos públicos seleccionados. El visor público requiere tanto su página como el GLB de QA en caché para volver a abrir sin red. La caché verificada de Holistic se administra aparte. No se incluye el HTML privado de Atención, Historial o Laboratorio en la caché de la PWA. Un borrador puede sobrevivir en la pestaña abierta. Cerrar o recargar puede perderlo. No hay una cola persistente de envíos sin conexión.

<a id="entrada"></a>
## 2. De una imagen al vector del modelo

![Descomposición del vector de 138 características](figures/02-entrada.svg)

1. [Cámara](../../apps/web/src/features/camera/infrastructure/browser-camera-service.ts) solicita video frontal sin micrófono tras la acción de la persona. Se necesita HTTPS o localhost. Con permiso denegado sigue disponible la escritura.
2. [CameraPanel](../../apps/web/src/features/attention/presentation/components/CameraPanel.tsx) limita la vista previa a unos 10 Hz. Usa 5 Hz si el navegador declara ahorro de datos, hasta cuatro núcleos o hasta 4 GB. La [cadencia adaptativa](../../apps/web/src/features/sign-recognition/application/preview-cadence.ts) pasa a 4 Hz tras cuatro observaciones seguidas sin manos. Recupera la frecuencia anterior cuando detecta una mano. Dos detecciones de al menos 70 ms limitan la vista a 5 Hz hasta acumular seis por debajo de 45 ms. Durante la captura se omite esta reducción y v4 pide 33 ms por cuadro. Es un objetivo. El tiempo efectivo depende de la cámara, la copia del fotograma y la inferencia.
3. [Detector](../../apps/web/src/features/sign-recognition/infrastructure/browser-landmark-detector.ts) intenta un Worker cuando está habilitado y hay soporte. El [Worker](../../apps/web/src/features/sign-recognition/infrastructure/holistic.worker.ts) recibe un ImageBitmap transferible y devuelve coordenadas de manos y postura. Cierra el bitmap tras procesarlo. La inicialización puede volver al hilo principal. GPU y CPU son delegados de Holistic. ONNX se ejecuta por separado.
4. [Preprocesamiento](../../apps/web/src/features/sign-recognition/domain/landmarks.ts) mantiene el orden derecho, postura, izquierdo del contrato `lsb-v4-138-v1`. Usa X e Y relativas al mínimo de cada mano, distancia de cada punto a la nariz y ángulos de postura respecto a la nariz. Si falta esta referencia se usa (0,5, 0,2). El vector se inicializa con ceros. No incorpora profundidad ni expresiones faciales.
5. El [segmentador](../../apps/web/src/features/sign-recognition/application/continuous-sign-segmenter.ts) usa dos pasos de movimiento con umbral 0,012 y espera reposo a 0,006 durante 350 ms o un máximo de 1 200 ms antes de rearmarse. Una seña estática puede tener dificultades para activar esta regla. En cambio, el control de calidad del estudio considera el movimiento solo informativo.
6. La [cola de reconocimiento](../../apps/web/src/features/sign-recognition/application/continuous-recognition-pipeline.ts) permite una inferencia activa y un segmento pendiente. Si llega otro, informa sobrecarga. Un salto superior a 1 s reinicia el segmento. Se requieren manos presentes en al menos 15 de los 30 fotogramas. Esta regla es diferente del 70 % de mano completa exigido para grabaciones.

**Posible optimización.** Medir por separado preparación de bitmap, tiempo del Worker, intervalo efectivo y cuadros perdidos. El ajuste opcional `NEXT_PUBLIC_MEDIAPIPE_MAX_EDGE` reduce la imagen enviada al Worker. Conviene probar 1 280 frente a resolución nativa con los mismos videos y comparar manos pequeñas, oclusiones y señas rápidas antes de fijarlo.

<a id="modelo"></a>
## 3. Qué hace exactamente el ONNX v4

![Dos bloques del codificador, atención, proyección y capa de salida](figures/03-transformer.svg)

Se inspeccionó el grafo del [artefacto ONNX](../../apps/web/public/models/lsb-reference-v4/model_transformer_enco_v4.onnx) y se contrastó su SHA-256 con la [ficha](../../apps/web/public/models/lsb-reference-v4/model-card.json). Hay 120 nodos y 1 796 404 valores en los tensores inicializadores. La ficha indica 5 800 secuencias de entrenamiento. La procedencia y el tamaño por sí solos no demuestran desempeño con personas nuevas.

| Operación | Forma observada o derivada | Interpretación |
|---|---|---|
| Ventana y proyección | 1 × 30 × 138 | Se aplica una matriz 138 × 138 y se suma posición aprendida. |
| Q, K y V | 138 → 1 104 por proyección | Cada proyección se reorganiza como 1 × 30 × 138 × 8. |
| Atención | Q y V de 1 × 8 × 138 × 30, K transpuesta de 1 × 8 × 30 × 138 | Al multiplicar se contrae el eje de 30. Cada cabeza produce 138 × 138 puntuaciones. El grafo divide por √30 y aplica softmax en el último eje. |
| Combinación | 8 × 138 × 30 → transposición y reshape → 30 × 1 104 | La proyección vuelve a 138. Se suma la entrada residual y se normaliza. |
| Red densa | 138 → 552 → 138 | ReLU entre capas, otra suma residual y normalización. El bloque completo se repite dos veces con pesos distintos. |
| Clasificación | 4 140 → 58 logits | Se aplana la ventana. La [aplicación](../../apps/web/src/features/sign-recognition/infrastructure/onnx-sequence-classifier.ts) calcula probabilidades a partir de los logits y la distancia entre los dos primeros resultados. |

**Por qué importa la forma.** Hay 8 × 138 × 138 = 152 352 puntuaciones por bloque. Una matriz completa en float32 ocuparía 609 408 bytes. Es una estimación de almacenamiento de un tensor, no una medición de RAM. La entrada reutilizable de 4 140 float32 ocupa 16 560 bytes. Sustituir la atención por una matriz temporal de 30 × 30 cambiaría el modelo y exigiría validar nuevos pesos. El nombre Transformer tampoco implica que use BERT ni que traduzca una conversación.

**Decisión visible.** El [registro](../../apps/web/src/features/sign-recognition/infrastructure/browser-recognition-runtime.ts) enlaza únicamente el modelo LSB v4 con el preprocesador aprobado. Se comprueba la identidad del archivo y ONNX Runtime Web usa WASM con un hilo. El [manifiesto](../../apps/web/src/features/sign-recognition/domain/model-catalog.ts) exige confianza ≥ 0,50 y margen mínimo 0. El margen actual no descarta dos clases casi empatadas. La [política](../../apps/web/src/features/sign-recognition/application/model-capture-policy.ts) comprueba ID y versión y evita repeticiones de la misma etiqueta dentro de 900 ms. Un valor de 0,50 no equivale a una tasa de acierto del 50 %. Para calibrarlo, medir aceptación falsa, rechazo y repeticiones intencionales por clase.

<a id="niveles"></a>
### Selección automática por nivel

![Decisión de cobertura, validación y recursos](figures/M-niveles.svg)

En **Atención → Ajustes de captura → Nivel y sección** la persona indica el vocabulario que necesita. General conserva toda la cobertura de v4. La dificultad aquí representa el alcance de una tarea. Clasificar la complejidad motora de cada seña exige evaluación con personas usuarias de LSB. Una seña imprescindible debe seguir en el básico aunque su movimiento sea complejo.

| Sección | Cobertura mínima | Qué añade |
|---|---:|---|
| 1 · Básico | 43 | 28 letras, 1 a 10, HOLA, BUENOS DIAS, GRACIAS, POR FAVOR y espacio |
| 2 · Presentación personal | 49 | YO, NOMBRE, ES, MI, TRABAJO, VIVO |
| 3 · Profesiones | 55 | Nivel 2 y seis profesiones |
| 3 · Ciudades | 52 | Nivel 2 y La Paz, Sucre, Cochabamba |
| General | 58 | Ambas secciones y los niveles inferiores |

**Regla del [selector](../../apps/web/src/features/sign-recognition/application/recognition-levels.ts).** La lista parte del registro compatible. Se exige LSB, permiso de ejecución y cada etiqueta exacta. El espacio sirve para el deletreo. Se prefieren modelos validados. La excepción experimental automática es la referencia v4 identificada por ID, versión y huella. Si faltan candidatos para un nivel se deshabilita esa opción. Al abrir se busca General y, si falta, un modelo que cubra el básico. Al cambiar de nivel, ahorro de datos, cuatro núcleos o menos o hasta 4 GB declarados favorecen el archivo menor entre candidatos de igual estado. En otros equipos se favorece mayor cobertura y luego menor tamaño. Son indicios de recursos. Los bytes no predicen latencia. Se preserva la selección manual entre modelos habilitados que cubren el nivel. Durante carga, captura, procesamiento y revisión el selector queda bloqueado.

**Un modelo a la vez.** Hoy todos los niveles usan v4. No se recortan logits, no se reduce el archivo y no se cargan clasificadores en paralelo. Se evita reiniciar el modelo si su ID sigue siendo el mismo. Los ONNX de prueba del laboratorio quedan fuera del registro. La comprobación de cobertura solo garantiza etiquetas presentes.

**Ampliación propuesta.** SÍ, NO y AYUDA faltan en v4. Acordar glosas, variantes y prioridades con personas sordas y revisores de LSB. Grabar y etiquetar ejemplos, separar participantes, evaluar por etiqueta y probar el rechazo de señas desconocidas. Para graduar dificultad, registrar una o dos manos, movimiento, oclusiones y rasgos no manuales. Señales faciales o gramática fuera del contrato actual requieren una revisión del extractor. Antes de ampliar el conjunto obligatorio, disponer de un modelo de respaldo que también lo cumpla. Incorporar las nuevas etiquetas al contrato y a las pruebas de regresión de todos los niveles. Salud y trámites podrían ser próximas secciones independientes del nivel 3.

<a id="atencion"></a>
## 4. Atención, respuesta visual e historial

![Rutas para reconocer, responder y gestionar conflictos](figures/04-atencion.svg)

<a id="turno"></a>
### Solicitud de turno en una pantalla compartida

![Solicitud, respuesta y confirmación con retorno al personal si se pide apoyo](figures/O-turno.svg)

En `/atender`, inicia una atención o termina de revisar cualquier trabajo pendiente. Elige **Guiar solicitud de turno**. La [guía](../../apps/web/src/features/attention/presentation/components/TurnGuide.tsx) oculta la conversación anterior mientras se comparte la pantalla. La institución sigue a cargo de reservar el turno y contactar a intérpretes.

1. **Persona atendida.** Puede elegir una frase, escribir y corregir antes de confirmar. Si elige «Usar señas», la cámara requiere activación. El modelo v4 carece de TURNO. El teclado sigue disponible. Solo una propuesta de cámara revisada y guardada pasa al siguiente paso por esa vía.
2. **Personal.** Comprueba la solicitud, explica el siguiente paso y revisa lo escrito o dictado. El proveedor de dictado del navegador puede procesar el audio. Si falla el envío, se conserva el borrador. Tras guardar se muestra la respuesta en letra grande. No hay traducción validada en LSB del trámite completo.
3. **Persona atendida.** Puede responder, pedir otra explicación o solicitar un intérprete. Tras confirmar un nuevo mensaje o pedir apoyo se vuelve al personal y hace falta otra respuesta. La [máquina de estados](../../apps/web/src/features/attention/application/turn-guide.ts) vincula «Sí, entendí» al identificador del último mensaje enviado por el personal. Se puede volver a revisar antes del cierre.
4. **Cierre.** El personal confirma por separado que finalizará la atención. Un fallo de guardado deja la atención abierta. Se puede salir de la guía y continuar en atención libre sin afirmar que la persona entendió.

**Privacidad.** La solicitud de teclado y la decisión de comprensión solo viven en la memoria de la guía. Al salir, recargar o cerrar se pierden. En el historial quedan las propuestas de cámara confirmadas, las respuestas del personal y el estado del trámite. Una respuesta que copie datos personales también los conservará. El cierre por sí solo no acredita comprensión. Ninguna de estas elecciones entrena al modelo.

**Prueba reproducible.** Con las dependencias web instaladas, desde `apps/web` ejecuta `CHROMIUM=/ruta/al/ejecutable SIGNALINK_CAPTURE=1 node qa/turn-guide.mjs`. El [recorrido](../../apps/web/qa/turn-guide.mjs) usa esbuild 0.25.12 y playwright-core 1.54.2 disponibles en el entorno de prueba. Simula la persistencia, la navegación y la carga dinámica. Comprueba la sugerencia de turno, la respuesta sobre renovación, la protección del borrador, corrección, salida, fallo de envío, nueva explicación, solicitud de intérprete y cierre a 1440 y 390 px. No prueba una cámara física, un teléfono real, la sesión remota de Supabase ni la comprensión lingüística. Las [pruebas de estado](../../apps/web/src/features/attention/application/turn-guide.test.ts) cubren además la propuesta de cámara, mensajes desactualizados y errores de cierre.

<a id="intenciones"></a>
### Intenciones y contexto en la guía

El [ensayo neuronal de diálogos](entrenador.md#dialogos) funciona por separado en el laboratorio. Esta guía mantiene las reglas locales.

![Dos intervenciones de la persona y la pregunta de enlace del personal](figures/Q-intenciones.svg)

**Entrada.** La guía emplea la solicitud escrita que la persona confirmó o el texto revisado de la cámara tras guardarlo. El [compositor de señas](../../apps/web/src/features/attention/application/sign-transcript.ts) puede combinar HOLA, YO, el deletreo T U R N O y POR FAVOR. El resultado «HOLA YO TURNO POR FAVOR» es un ejemplo técnico de entrada. TURNO sigue fuera de las clases directas de v4. La guía no traduce la gramática de la LSB ni valida la secuencia como expresión lingüística.

**Decisión local.** El [asistente de intenciones](../../apps/web/src/features/attention/application/guide-intent.ts) opera sobre el mensaje completo normalizado. Trata saludos, turnos, renovación de documentos, ayuda, intérprete, requisitos, costo y repetición con patrones cerrados. «No quiero un turno» o «turno o intérprete» piden aclaración. Los botones de apoyo tienen prioridad. No calcula probabilidades ni descarga pesos adicionales. La comparación no usa vídeo, fotogramas, una API externa ni historiales de otras atenciones.

**Respuesta.** Solo el personal ve la interpretación propuesta. «Usar como borrador» copia una frase predefinida si el editor está vacío. El envío requiere una acción del personal y utiliza la ruta de mensajes existente. Una frase modificada se registra como texto escrito. La interfaz destaca las preguntas terminadas en «?» para invitar a responder. Se evita repetir la misma sugerencia si coincide con la respuesta anterior. El personal puede ignorarla.

**Contexto limitado.** Al pulsar «Responder», la guía conserva el mensaje confirmado y la respuesta del personal de ese intercambio. Si para un turno se preguntó «¿Para qué trámite necesitas el turno?» y la persona confirma «Renovar mi documento», puede sugerir «¿Qué documento quieres renovar con ese turno?». Otra pregunta conserva el significado independiente de la renovación. Las variantes no contempladas requieren revisión manual. Guardar la nueva respuesta del personal elimina el contexto anterior de la guía. También se descarta al salir. Las respuestas del personal y las señas revisadas permanecen en el historial según las reglas habituales.

**Límites y pruebas.** Escribir «sí» o «no» nunca confirma comprensión, autoriza trámites ni cierra la atención. Solo el botón explícito asociado al último mensaje enviado permite avanzar al cierre. Las [pruebas de intenciones](../../apps/web/src/features/attention/application/guide-intent.test.ts) y de estado son comprobaciones funcionales. Antes de evaluar utilidad real, probar los intercambios con personas sordas y personal de atención y registrar correcciones, ambigüedades y comprensión, con consentimiento.

### Atención libre y servicios compartidos

**Caso de uso.** Una persona hace una seña. Si se propone HOLA, el [compositor](../../apps/web/src/features/attention/application/sign-transcript.ts) la agrega a un borrador. Une caracteres consecutivos de deletreo, trata LL como dígrafo y gestiona espacios. El personal corrige o descarta antes de confirmar. Una respuesta se puede escribir, dictar en es-BO o elegir de frases frecuentes. El contenido de una atención no pasa automáticamente al dataset.

**Camino inverso.** El [catálogo](../../apps/web/src/features/lsb-catalog/application/resolve-lsb-expression.ts) busca la frase completa o su alias normalizado. Hay 19 saludos documentados y un catálogo separado de dactilología. El [resolutor de clips](../../apps/web/src/features/lsb-catalog/application/resolve-animation.ts) exige coincidencia del identificador. Sin coincidencia no reproduce otra seña. HOLA y las poses técnicas siguen pendientes de validación lingüística.

**Rig y costo gráfico.** El [manifiesto V5.32](../../apps/web/public/avatars/signalink_avatar_v5_refined.manifest.json) declara una piel, 43 articulaciones y 42 clips. Los clips incluyen pruebas y movimientos auxiliares. No representan 42 traducciones. Con el GLB se cargan el esqueleto, los pesos que vinculan la malla a los huesos y las pistas de animación. [GltfAvatar](../../apps/web/src/features/avatar/GltfAvatar.tsx) enlaza las acciones al modelo con el mezclador de Three.js y controla pausa, velocidad, bucle y posición. [AvatarScene](../../apps/web/src/features/avatar/AvatarScene.tsx) limita la densidad de píxeles a 1–1,5 y dibuja bajo demanda cuando está en pausa. La variante IK opcional reproduce animación preparada en el archivo. El navegador no resuelve una cadena IK por fotograma a partir de la cámara.

**Persistencia y concurrencia.** El [estado de atención](../../apps/web/src/features/attention/application/attention-store.ts) usa Zustand para borradores y peticiones. El [repositorio](../../apps/web/src/features/attention/infrastructure/attention-repository.ts) reutiliza el identificador de una operación al recuperar respuestas ambiguas. Para modificar notas compara `notes_revision` y `session_started_at`. Por ejemplo, si dos pantallas leyeron revisión 3 y una guarda la 4, la otra debe actualizar y revisar el texto. Tras reabrir, la marca de sesión cambia. El trigger del servidor comprueba los mensajes frente a la sesión activa. Se preservan minutos y milisegundos residuales entre sesiones. No se promete entrega exactamente una vez en todas las interrupciones de red.

```mermaid
stateDiagram-v2
    [*] --> Activa
    Activa --> Activa : Guardar mensaje o nota vigente
    Activa --> Completada : Finalizar
    Completada --> Activa : Reabrir con nueva marca
    Activa --> Cancelada : Cancelar
    Cancelada --> [*]
```

Con la [consulta paginada](../../apps/web/src/features/attention/infrastructure/history-rpc.ts) habilitada, Postgres devuelve conteo, página y hasta cuatro mensajes por resumen. Un corte temporal reduce las variaciones por nuevas altas. No congela todas las ediciones entre solicitudes. En historiales extensos interesa medir el tiempo de páginas profundas y comparar paginación por cursor con el desplazamiento actual.

<a id="estudio"></a>
## 5. Grabación, revisión y retiro

![Ciclo de una toma desde el consentimiento hasta la retirada](figures/05-estudio.svg)

La **intención** describe el trámite, por ejemplo «pedir ayuda». La **glosa** representa la seña que identificó quien revisa. La **variante** es una anotación regional explícita para una toma de una versión. El departamento indica procedencia, sin determinar por sí mismo una variante lingüística.

| Etapa | Qué se comprueba | Qué queda guardado |
|---|---|---|
| Plan LSB | Hasta 20 intenciones propuestas. Personas × repeticiones × intenciones. | Plan en memoria exportable a JSON. Los lotes del plan y las versiones del dataset tienen contadores separados. |
| [Estudio](../../apps/web/src/features/model-lab/Studio.tsx) | Permiso externo, código estable del participante y referencia de consentimiento. Cámara sin audio, hasta 15 s y 8 MiB. | Al guardar, se crea la fila en estado uploading, se sube al bucket privado y se confirma pending. El borrador previo vive en memoria. |
| [Análisis](../../apps/web/src/features/model-lab/quality.ts) | Descarga verificada con tamaño y SHA-256. Con duración conocida, intervalo objetivo de 33 ms o duración / 100, el mayor de ambos. Máximo 100 cuadros. | Métricas y matriz de T × 138, ligadas a la revisión de la toma. |
| [Calidad](../../apps/web/src/features/model-lab/Review.tsx) y [Tareas](../../apps/web/src/features/model-lab/Collaboration.tsx) | El titular confirma permisos, elige a otra cuenta y comparte una toma apta. La otra persona aprueba, pide repetir o rechaza. | Una decisión por evaluación. El permiso de entrenamiento es opcional e independiente de la aprobación. |
| Congelación | Bloqueo por titular y comprobación de que las fuentes siguen disponibles. Se impiden conjuntos vacíos, repetidos del mismo esquema o de más de 10 000 en v2. | Metadatos y referencias a las matrices de cada revisión. El JSON no incluye el video. |
| [Panel](../../apps/web/src/features/model-lab/Training.tsx) | El resumen SQL omite matrices. Las variantes requieren rol de revisión y valor anterior coincidente. | Las variantes quedan separadas del JSON congelado. No se copian automáticamente al siguiente dataset. |

**Reglas de calidad.** Las [reglas](../../apps/web/src/features/model-lab/quality-rules.ts) exigen al menos cinco muestras. Al menos una mano con sus 21 puntos dentro del margen del 2 % debe verse en el 70 % de los cuadros. Nariz y ambos hombros deben estar dentro del margen en el 70 %, con visibilidad de al menos 0,5 si se informa. Los porcentajes se redondean a enteros. El movimiento es informativo. Estas reglas pueden aceptar una imagen estática y no aseguran que ambas manos estén completas en una seña bimanual. El servidor comprueba forma y umbrales declarados. No repite la inferencia del navegador.

**Retiro.** Una corrección invalida la evaluación anterior. Al eliminar una toma se retira el objeto antes de sus metadatos. Las versiones afectadas conservan la referencia histórica, pero pierden contenido y anotaciones. Una descarga previa queda fuera del alcance del servidor. Antes de invitar a participantes reales hacen falta un procedimiento verificable de consentimiento, plazo de conservación, rastreo de copias y acreditación de las personas revisoras. Los datos seudonimizados siguen siendo sensibles.

<a id="colaboracion"></a>
### Revisión colaborativa

![Acciones de quien graba y de quien revisa](figures/Z-colaboracion.svg)

La [migración de colaboración](../../supabase/migrations/20261227192641_signalink_studio_collaboration.sql) expone `studio_collab` a sesiones autenticadas. Comprueba personal activo y membresía. Las tablas de códigos y tareas tienen RLS y se consultan a través de la función. Una tarea se asocia a la toma, su revisión y la ejecución del análisis. Un índice parcial admite una sola tarea pendiente por ejecución. La asignación bloquea la toma para coordinar escrituras simultáneas. Un disparador también impide que la ruta anterior de aprobación acepte la evaluación propia.

La bandeja del revisor excluye los códigos de participante y consentimiento. La política de Storage permite leer el objeto asignado mientras la tarea está pendiente y vigente. El vídeo puede identificar a su protagonista. La aplicación verifica el tamaño y la huella y exige llegar al final antes de confirmar. El servidor no puede acreditar que alguien prestó atención, obtuvo el consentimiento documentado ni interpretó correctamente la seña.

Si la cuenta titular retira una aprobación con permiso de uso, se desautoriza la evaluación y se invalidan las versiones que la incluyen y los trabajos dependientes. El titular necesita permiso de revisión para congelar sus propias versiones. La asignación no transfiere a la otra cuenta la titularidad del material ni permite combinar colecciones de distintas cuentas.

<a id="catalogo-atencion"></a>
### Catálogo de atención

![Dos sentidos de la comunicación en un trámite presencial y estudio separado](figures/N-atencion-lsb.svg)

En **Laboratorio → Catálogo**, el personal habilitado para el estudio puede consultar 20 situaciones de atención. El [catálogo de trabajo](../../apps/web/src/features/model-lab/attention-catalog.ts) combina 57 etiquetas del clasificador, una propuesta en español por situación y dos términos de confirmación. Excluye la salida de espacio y elimina duplicados. Se priorizan AYUDA, SÍ, NO, REPETIR e INTÉRPRETE como hipótesis de trabajo para consultar con personas sordas. Estas cinco expresiones no están en la cámara v4. No se ha cambiado el contrato mínimo del selector.

| Pregunta para el personal | Qué comprueba la ficha | Qué sigue pendiente |
|---|---|---|
| ¿Puede la persona expresar su solicitud por cámara? | Correspondencia exacta en las etiquetas de v4. | Comprobar la interpretación con la persona antes de confirmar. |
| ¿Puede el personal responder visualmente? | Referencia del módulo, pose de deletreo o clip provisional de ese término. | Validar la respuesta completa en LSB. Mantener el texto y ofrecer un intérprete cuando corresponda. |
| ¿Hay evidencia de entrenamiento? | Tomas, participantes distintos, regiones y variantes para la glosa de una versión vigente. | Evaluar con personas nuevas. Un ejemplo sintético solo comprueba el software. |
| ¿Dónde falla el candidato? | F1 de prueba y confusión de validación de la última revisión exitosa para esa versión y modo. | Una métrica ausente queda en blanco con un guion. No se aplica a la cámara v4 ni al avatar. |

[La ficha](../../apps/web/src/features/model-lab/AttentionCatalog.tsx) consulta las versiones vigentes, el resumen del estudio y los resultados por cuenta, sin descargar vídeo ni pesos. Para contar coincidencias normaliza mayúsculas, espacios y Unicode NFC conservando tildes y Ñ. Las glosas sin correspondencia permanecen visibles en Entrenamiento. Una coincidencia textual no demuestra equivalencia lingüística. El botón Actualizar vuelve a la versión vigente más reciente.

**Preparar toma** abre Estudio con la intención elegida y muestra el objetivo en español mientras coincida con esa intención. No asigna glosas ni transfiere datos de la persona atendida, audio, vídeo ni consentimiento. Una intención de estudio puede requerir varias señas. La persona revisora debe evaluar la toma y decidir la glosa. Para volver a usar las fichas, exportar el plan de trabajo e importarlo en otra sesión. Solo se guardan atributos de planificación editados. El plan es local y reemplaza el borrador en memoria tras confirmación. No aprueba animaciones ni modifica las versiones de Supabase.

<a id="piloto-turno"></a>
### Entrenar el piloto de turnos sin perder el básico

![Del objetivo de grabación a la comprobación de etiquetas del candidato](figures/P-piloto.svg)

**Catálogo.** La primera tanda reúne TURNO, AYUDA, SÍ y NO. TURNO arranca con prioridad alta. Las otras tres siguen siendo obligatorias en la planificación. REPETIR e INTÉRPRETE conservan su prioridad. Para SÍ y NO se elige una situación del estudio antes de preparar la toma. El objetivo solo orienta la grabación. El catálogo usa la versión consultada, distingue simulación de datos revisados y deja los conteos sin mostrar si la lectura falla.

**Entrenamiento → Red neuronal.** Elige «Turno con vocabulario básico». El [control de cobertura](../../apps/web/src/features/model-lab/training-priorities.ts) se aplica en el panel antes de encolar, tanto desde cero como con una base compatible. Se conserva al cambiar de dataset dentro de Entrenamiento. La opción predeterminada «Experimento del laboratorio» admite estudios parciales. El objetivo es local al panel y no modifica el contrato de la cola.

- Cada una de las 42 glosas del básico debe estar en entrenamiento, validación y prueba. Un participante no puede aparecer en grupos distintos, incluso con glosas diferentes.
- Para cada objetivo nuevo hacen falta también los tres grupos y la meta de tomas de **Cobertura** (5, 10, 20 o 50). El catálogo usa 10 como referencia inicial. El mínimo adicional es el mayor entre el déficit de tomas y el número de grupos ausentes. Con 10 tomas solo de entrenamiento todavía hacen falta dos, de personas distintas y asignadas a los grupos que faltan. Esta meta organiza la recogida de datos. La exactitud y la diversidad regional requieren evaluaciones propias.
- La revisión completada muestra las salidas exactas que faltan. El espacio es un control adicional para deletrear, no se graba como glosa. Si el entrenador omite este control el candidato seguirá incompleto para la cámara. La cobertura tampoco garantiza compatibilidad de arquitectura ni calidad lingüística. Mantener v4 hasta resolver estos puntos, evaluar regresiones y validar el uso con personas sordas.
- El entrenamiento incremental reutiliza una revisión neuronal compatible del laboratorio. No se importan los pesos de v4. Las clases ausentes necesitan ejemplos revisados antes de que el aprendizaje activo pueda puntuar sus errores de validación. Las atenciones no aportan tomas automáticamente.

**Verificación local.** Ejecutar `node qa/attention-catalog.mjs` y `node qa/neural-panel.mjs` desde `apps/web` con Chromium, esbuild y playwright-core. El segundo ensayo alterna una versión incompleta, otra con las 46 glosas y la primera de nuevo. Verifica que se habilita y vuelve a bloquearse la cola del piloto. Son datos y trabajos simulados.

**Criterio de evaluación propuesto.** Con consentimiento, observar si la persona pudo formular su necesidad, si el personal entendió y si la persona pudo confirmar el paso siguiente en la modalidad que prefiera. Medir por trámite los intercambios completados sobre los intentados, correcciones, tiempo y apoyos solicitados. Separar el resultado de comunicación del desempeño del modelo y registrar la modalidad utilizada. No penalizar el uso de intérprete. El panel no registra estas observaciones automáticamente.

**Reproducción de QA.** Desde apps/web, con esbuild y playwright-core disponibles y CHROMIUM apuntando al ejecutable local, ejecutar `node qa/attention-catalog.mjs`. Activar `SIGNALINK_CAPTURE=1` para capturas. El ensayo usa datos sintéticos con lecturas simuladas, sin credenciales. Comprueba anchos de 1440 y 390 px, acceso al catálogo, cambio de versión, planificación y apertura de Estudio sin encender la cámara.

<a id="evaluacion"></a>
## 6. Qué comparar y qué optimizar primero

![Separación por persona y resultados de dos clasificadores en el ensayo sintético](figures/06-evaluacion.svg)

En el ensayo se usaron vectores artificiales, sin grabaciones humanas. La versión 1 tenía 12 tomas sin participantes de prueba y no produjo métricas. La versión 2 contenía 48 tomas. Al filtrar La Paz quedaron 16. La edición de variantes se comprobó en escritorio y móvil emulado. Se retiraron la cuenta y los datos al terminar. El ejercicio no acredita exactitud lingüística.

La cobertura cuenta glosas presentes y códigos distintos. Con una meta de 10 y conteos 5, 6, 7, 8, 10 y 12 faltan **14** tomas, porque dos tomas extra de una glosa no cubren los huecos de otra. Para conocer las señas con cero ejemplos habría que cruzar la versión con un catálogo objetivo aprobado. El valor 10 es una meta operativa ajustable.

La figura reproduce el ensayo histórico de dos clasificadores. El [anexo incremental](incremental.md) describe el tercer comparador y la prueba temporal posterior.

La separación usa un código estable por persona y un reparto objetivo 80/10/10. Los porcentajes reales pueden variar. [Los dos clasificadores originales](../../apps/web/src/features/model-lab/training-models.ts) comparan medias de 138 características por toma con distancia euclídea. El centroide calcula el promedio de cada clase. El vecino más cercano compara ejemplos individuales. Se usa la versión completa, excluyendo validación. Se rechazan participantes compartidos o glosas sin representación en ambos grupos. La exactitud mide aciertos totales y F1 macro da el mismo peso a cada glosa. Nueve ejemplos de prueba permiten que un solo acierto cambie el resultado en 11,1 puntos porcentuales.

El [evaluador de corpus](../../model-lab/README.md) es un flujo aparte. El JSON del estudio (v1 o v2) no se conecta directamente al archivo ONNX. Faltan un mapeo revisado de clases, tiempos de muestreo compatibles y pruebas con personas no vistas. ASL, LSA y CSL se muestran como referencias de investigación. Sus etiquetas y lenguas no son intercambiables con LSB.

**Rendimiento** compara archivos locales con el conjunto de prueba de una versión v2. El [ensayo con cinco redes temporales](entrenador.md#rendimiento-en-el-navegador) mide qué cambia al reducir la red, usar un maestro y cuantizar. La atención sigue utilizando el Transformer LSB v4. El ensayo no mide el costo del detector de manos ni reemplaza el modelo de atención.

### Decisiones propuestas para la próxima iteración

| Orden | Hipótesis | Prueba que permitiría decidir |
|---|---|---|
| 1 | El detector limita más la cadencia que el clasificador. | Mismos clips en teléfonos reales, con sesión fría y caliente. Comparar CPU y GPU por dispositivo, capturar p50 y p95, cuadros descartados, temperatura y latencia de la interfaz. Mantener el candidato solo si conserva calidad por glosa. |
| 2 | Las medias temporales pierden movimientos significativos. | Conservar marcas de tiempo por muestra y evaluar remuestreo, máscaras de mano ausente y un clasificador temporal sobre las mismas personas reservadas. Comparar F1 por glosa y región, matriz de confusión y tasa de abstención. |
| 3 | El umbral fijo deja pasar errores de alto costo. | Calibrar confianza y margen con validación. Evaluar una sola vez sobre prueba independiente. Revisar falsos positivos con personas competentes en LSB. |
| 4 | Un saludo rígido puede mejorar sin más cálculo en el navegador. | Comparar clips con y sin coordinación de clavícula, hombro, codo, muñeca y mirada. Revisar silueta, colisiones y claridad de la mano con evaluadores sordos. Medir tiempo de cuadro y memoria con el mismo dispositivo. |
| 5 | Comparar versiones v1 completas y v2 por referencias. | Medir bytes por versión y costo de lectura. Verificar en QA compartida que retirar una fuente sigue anulando todas sus descargas. |

Para proponer un cambio, indicar **diagrama y bloque**, problema observado, equipo, medida inicial, cambio a probar y condición para revertirlo. [Guía de operación y mantenimiento](operacion.md).
