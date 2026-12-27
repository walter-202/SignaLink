# Guion de pruebas de extremo a extremo por rol

**Objetivo de aceptación**. Una persona puede hacerse entender, revisar lo que se va a guardar, pedir otra explicación y salir con el siguiente paso claro. Una nueva revisión del modelo debe conservar esas posibilidades aunque falle la cámara o falten recursos.

[Manual de usuario](../manual-usuario.md) · [Arquitectura](../architecture/README.md) · [Banco LSB](../architecture/entrenador.md#banco)

## Preparación y evidencia

Ejecutar cada recorrido primero en escritorio a 1440 × 900 y después a 390 × 844 con interacción táctil. Repetir permisos, instalación, teclado virtual, memoria y cámara en un Android y un iPhone físicos. Usar una compilación de QA servida por HTTPS, el idioma español, zona de prueba de Bolivia y perfiles de navegador separados. La emulación verifica la interfaz, pero no reproduce la memoria, el calentamiento ni los permisos de un teléfono.

- **Entorno aislado**. Usar cuentas y datos ficticios ya habilitados para el ensayo. Para probar que el historial no se comparte, preparar dos cuentas propias de prueba. Para consentimiento, grabación, edición, retirada o eliminación, usar exclusivamente material sintético desechable en un entorno habilitado para esas operaciones.
- **Conjunto de prueba**. Reservar una versión de entrenamiento y otra posterior compatible, una retirada y un banco de evaluación con personas ajenas a todos los entrenamientos. Separar la cohorte de simulación de la real. Para probar el registro, usar tres revisiones conocidas con 126, 131 y 132 aciertos de 132. La segunda pierde un HOLA.
- **Por cada fila**. Probar el dato válido, borrar el campo, introducir el valor de borde, intentar el inválido y corregirlo sin recargar. Alternar teclado y tacto. Tras enviar, repetir el toque y recargar. Verificar en la pantalla de destino el número de elementos y los valores que debían persistir. Volver atrás y repetir con otro rol.
- **Ficha de ejecución**. Anotar versión de la app, versión del dataset, revisión y huella del modelo cuando procedan, fecha, rol, navegador, dispositivo, caso, entrada ficticia, resultado previsto, resultado observado, evidencia, incidencia y responsable. Marcar cada caso como pasado, fallido, bloqueado o pendiente. Si el dato se simuló, indicarlo en la misma fila. Ocultar credenciales, rostros, códigos de consentimiento y claves de sesión.
- **Condiciones transversales**. Repetir un guardado con la red interrumpida y volver a conectarse. Distinguir carga, lista vacía, datos desactualizados, falta de permiso y fallo de conexión. Comprobar foco visible, mensajes leídos por tecnología de asistencia, cierre de diálogos, retorno de foco, contraste alto, zoom de 200 % y ausencia de desplazamiento horizontal en los controles de cada paso.

## Quién interviene

| Perfil de prueba | Preparación | Qué verificar |
|---|---|---|
| V · visitante | Navegador sin sesión | Puede llegar al ingreso. No ve expedientes, cámara activa o panel de estudio. |
| P · cuenta pendiente | Autenticada, sin acceso activo del personal | Ve la indicación de acceso pendiente y puede cambiar de cuenta. |
| A y B · personal | Dos cuentas activas en `staff_access`, fuera de la lista del laboratorio | Cada una abre sus atenciones y su propio historial. La persona atendida usa la pantalla bajo supervisión y no necesita otra cuenta. |
| L · planificación | Personal activo incluido en `SIGNALINK_LAB_ADMIN_IDS`, sin afiliación al estudio | Compara referencias, crea un plan local y consulta lotes. |
| C · captura | Igual a L, con afiliación en `studio_members` y sin `can_review` | Ve Catálogo, Estudio y Calidad. Trabaja con tomas propias y analiza calidad. No puede emitir decisiones de revisión ni crear versiones. |
| R · revisión | Igual a C, con `can_review` | En lugar de Calidad ve Revisión y tiene acceso a Datasets y Entrenamiento. Revisa tomas propias y opera el panel neuronal en la cohorte permitida. |
| Proceso de entrenamiento | Ejecutor de QA configurado aparte | Consume trabajos en cola. No se inicia sesión como proceso desde el navegador. |

La persona atendida, la participante que autoriza una toma y quien interpreta LSB son participantes del flujo, sin un permiso técnico implícito. La marca `synthetic_qa` separa datos de simulación y reales. **R no hereda la biblioteca privada de C.** Para completar captura → revisión → dataset con el esquema de propiedad actual, usar R desde la captura. Repetir con C para verificar el límite. No compartir contraseñas ni material por fuera de la aplicación.

## 1. Acceso, instalación y salida

| Caso y control | Acción y datos | Resultado y recuperación esperados |
|---|---|---|
| A01 · entrada | Como V, abrir `/atender`, `/historial` y `/laboratorio`. Repetir como P. | Se requiere ingreso. P puede cerrar sesión para usar otra cuenta. No aparece información del usuario anterior. |
| A02 · correo | Vacío, `qa@`, después un correo de QA habilitado con espacios exteriores. | Requerido y con sintaxis de correo. Se eliminan los espacios exteriores al enviar. El foco permite corregir. |
| A03 · contraseña | Vacía, incorrecta y finalmente la propia de prueba. Probar Enter y doble clic en **Iniciar sesión**. | Se exige contraseña. El fallo no revela si la cuenta existe. El botón indica progreso y al terminar se puede reintentar. |
| A04 · destino | Iniciar desde cada ruta autorizada. Como A, abrir también Laboratorio desde su URL. Como L, entrar desde el menú. | Recuperar la ruta permitida. A no ve la opción de laboratorio ni su contenido. L ve Comparar, Plan LSB y Lotes. |
| A05 · PWA | Instalar desde un navegador compatible. En iOS probar Safari → Compartir → Agregar a pantalla de inicio. Cancelar una vez y abrir después en modo independiente. | La oferta depende del navegador. No pedir instalar de nuevo en la app ya instalada. Con la red caída, no presentar guardados ficticios. Verificar actualización del servicio en una compilación de producción de QA. |
| A06 · preferencias | Abrir y cerrar menú, ayuda, pantalla completa y configuración. Activar contraste alto, girar el móvil y regresar. | Los accesos siguen visibles. Si pantalla completa no está disponible, se conserva la navegación normal. |
| A07 · salida | Guardar el trabajo, cerrar sesión como A, iniciar como B y usar Atrás. Repetir con borrador ficticio pendiente y sesión vencida. | B no recupera notas, mensajes ni archivos de A. Registrar si hay pérdida de trabajo sin aviso. Si falla el cierre, permanecer en la pantalla y reintentar. |

## 2. Atención libre, cámara y respuesta

Usar **A** y una persona que represente a la usuaria. Comenzar sin cámara. La persona usuaria debe poder comunicarse por escrito si rechaza permisos.

| Caso y campo | Acción y datos | Resultado y recuperación esperados |
|---|---|---|
| T01 · atención | Iniciar dos veces desde dos pestañas y actualizar. Simular error de lectura al abrir. | Una atención activa. Ambas vistas convergen en la misma referencia tras recargar. Si la lectura falla, usar **Reintentar carga** antes de crear otra. |
| T02 · tipo de trámite | Alternar Registro ciudadano, Certificado de nacimiento, Renovación de documento, Solicitud de información y Orientación general. | El tipo elegido se conserva al recargar y aparece en el resumen y en el historial. Si una actualización falla, informar y comprobar el último valor guardado. |
| T03 · observaciones internas | Sin texto, una letra, 300 y 301 caracteres. Salir del campo. Editar la misma nota en dos pestañas. | El contador respeta 300. No enviar como respuesta. Verificar la revisión al guardar, que no se pierda un cambio concurrente y que se pueda descartar el cambio local fallido. |
| T04 · permiso | Rechazar cámara y luego permitirla. Probar sin dispositivo, fondo de pantalla y desconexión. | No se envían mensajes por abrir la cámara. Permanece la alternativa por teclado. Al apagar, cerrar pistas y comprobar que se apaga el indicador del sistema. |
| T05 · nivel y sección | En Ajustes de captura recorrer Básico, Presentación personal, Profesiones, Ciudades y General. | Comprobar respectivamente 43, 49, 55, 52 y 58 salidas **con** el control de espacio. Las primeras 42 glosas son comunes. Una sección sin un modelo autorizado compatible debe quedar indisponible. |
| T06 · modelo y motor | Elegir cada modelo habilitado, después Compatible y Worker si está disponible. Desmarcar y marcar la detección local. Repetir durante reconocimiento y revisión. | Ver nombre, versión y cobertura reales. Un cambio de motor no debe mezclar fotogramas. Bloquear cambios incompatibles en plena captura. Si falla la carga, reintentar o volver a escritura. |
| T07 · transcripción | Iniciar y detener reconocimiento continuo. Corregir el borrador a `HOLA`. Probar espacios, 500 y 501 caracteres, descartar y después confirmar otra propuesta. | Solo el texto válido confirmado una vez se añade a la conversación. El vídeo de Atención no queda guardado. Sin detección útil se conserva la vía escrita. |
| T08 · respuesta | Escribir espacios, 1, 500 y 501 caracteres. Insertar una frase frecuente, editarla y enviar con botón o Control/Comando + Enter. Simular un fallo de red al enviar. | Máximo 500. Una frase no se envía al seleccionarla. En el fallo persiste el borrador para corregir o reintentar. Verificar un único mensaje tras recuperar la conexión. |
| T09 · dictado | Sin soporte, permiso denegado y permiso concedido. Dictar una frase ficticia y detener. | Ofrecer teclado en todos los casos. La transcripción se revisa antes de enviar. Avisar de que el proveedor de voz puede procesar audio fuera del equipo. |
| T10 · avatar y referencia | Consultar `Hola`, `Gracias` y una expresión sin coincidencia. Comparar texto y ficha. Probar sin aceleración gráfica. | Distinguir demostración y seña validada. Una expresión desconocida conserva el texto y no inventa traducción. Registrar fallos del visor sin bloquear el intercambio escrito. |
| T11 · cierre | Intentar finalizar con dictado, captura, propuesta o respuesta pendiente. Resolver cada una. Pulsar **Seguir atendiendo** y después **Sí, finalizar**. | El diálogo explica el bloqueo. Cancelar conserva la atención. Finalizar muestra el estado finalizado y el recuento de mensajes. No admitir nuevos envíos hasta iniciar o reabrir una atención. |

## 3. Recorrido guiado con cambio de interlocutor

1. **G01 · personal**. Pulsar **Guiar solicitud de turno** con la conversación al día. Comprobar que no hay una respuesta anterior en la nueva solicitud. Ceder la pantalla.
2. **G02 · persona usuaria**. Probar ayuda, intérprete y solicitud de turno por separado. Escribir espacios y luego **No quiero un turno**. Revisar y confirmar. Debe pedir aclaración. Una frase negada no debe tratarse como solicitud afirmativa.
3. **G03 · persona usuaria**. Probar **Usar señas** y **Volver al teclado**. Escribir **Hola, quiero solicitar un turno**. Probar 500 y 501 caracteres. Elegir **Revisar solicitud**, **Corregir** y **Confirmar solicitud**. El texto escrito en la guía queda en el flujo local. Una propuesta de cámara confirmada sí se guarda.
4. **G04 · personal**. Pulsar **Usar como borrador**. Verificar que todavía no hay envío. Enviar **¿Para qué trámite necesitas el turno?** y devolver la pantalla.
5. **G05 · persona usuaria**. Pulsar **Responder**, volver al mensaje y responder **Renovar mi documento**. Revisar y confirmar. Esperar una propuesta relativa a la pregunta anterior. No incluir este texto local en el historial.
6. **G06 · personal**. Forzar fallo al enviar **Reintento** en la prueba simulada. Confirmar que no se reemplaza el texto al fallar. Cambiarlo a **Primero, dirígete a la mesa de información** y enviar.
7. **G07 · persona usuaria y personal**. Elegir **Explícamelo de otra forma**, recibir una explicación nueva, solicitar intérprete y esperar respuesta del personal. La solicitud informa al personal y no contacta por sí sola a terceros. No se emite ningún turno desde la aplicación.
8. **G08 · cierre**. Probar **Sí, entendí**, **Volver a revisar** y confirmar otra vez. Solo entonces finalizar. En una pasada independiente, salir de la guía sin confirmar comprensión. La atención debe seguir abierta y los mensajes ya enviados deben permanecer.

## 4. Historial y continuidad

| Caso | Pasos | Qué comparar |
|---|---|---|
| H01 · búsqueda | Con A, buscar referencia de T11, tipo de trámite, palabra de un mensaje y texto sin resultados. Probar 500 y 501 caracteres. | Seguir escribiendo rápidamente. El resultado final corresponde a la última búsqueda. Si se pegan más de 500 caracteres se conservan los primeros 500 y se informa del recorte. Limpiar devuelve el foco al buscador. |
| H02 · estado y fecha | Cruzar Todos, En atención, Finalizada y Cancelada con Hoy, Últimos 7 días, Últimos 30 días y Todas las fechas. Incluir datos a cada lado de medianoche local. | La ausencia de cancelaciones es válida. Verificar total, zona horaria, página inicial al cambiar filtros y **Limpiar filtros**. |
| H03 · detalle | Pasar de página, abrir un registro y la conversación completa, cambiar de fila durante una carga y simular error de lectura. | Referencia, estado, mensaje final, número de mensajes, observaciones y detalle deben coincidir. No mezclar filas. Reintentar sin crear otra atención. |
| H04 · reabrir | Cancelar la reapertura y repetir aceptando. Probar con otra atención ya activa. Repetir como B. | Conservar mensajes anteriores y una sola sesión activa. B no ve el registro de A. Si hay conflicto, volver a la atención actual y resolver pendientes. |

## 5. Laboratorio y planificación

| Caso y perfil | Interacción | Criterio y recuperación |
|---|---|---|
| L01 · L | Alternar Todos, LSA, ASL, CSL y LSB. Seleccionar referencia, desplegar vocabulario si existe, buscar un término y un valor inexistente. | Ficha, cantidad, país, límites y enlace corresponden a la selección. El modelo ejecutado en Atención no cambia al comparar fichas. |
| L02 · L | En Plan LSB elegir dos intenciones, tres participantes y cuatro repeticiones. Probar valores vacíos, decimales, 0, 1, 500, 501 para participantes y 1, 100, 101 para repeticiones. | Se esperan 24 clips en el primer ejemplo. Solo se admiten enteros 1–500 y 1–100. Sin intención nueva o con datos inválidos, no se puede guardar lote. |
| L03 · L | Guardar lote, abrir Lotes, intentar volver a elegir las mismas intenciones, crear un segundo lote, exportar el JSON y recargar. | Las intenciones previas quedan bloqueadas. Comprobar el acumulado. El plan es local. Al importar, cancelar primero y aceptar después. Rechazar JSON mal formado o mayor de 32 000 bytes sin perder el plan actual. |
| L04 · C y R | Catálogo → Buscar término o trámite. Buscar **hola**, **pedir ayuda** y texto inexistente. Cambiar filtro, quitar filtros y seleccionar el objetivo **SÍ**. | Diferenciar referencia escrita, disponibilidad de cámara y clip. **AYUDA**, **SÍ**, **NO**, **REPETIR** e **INTÉRPRETE** exigen comprobar cobertura específica. No deducirla del número de glosas básicas. |
| L05 · C y R | Editar prioridad, movimiento, manos, componente facial y región. Probar los valores pendientes, **Dinámico**, **Dos**, **Necesario** y **LP**. | La prioridad obligatoria no puede degradarse. Cambiar una hipótesis no aprueba la seña ni cambia el reconocimiento. Exportar, cambiar y reimportar. Rechazar un plan incorrecto o mayor de 100 000 bytes. |
| L06 · C y R | Cambiar versión de evidencia, simular una retirada y actualizar. En una ficha sin situación propia, elegir contexto y pulsar **Preparar toma**. | No quedan métricas de una versión anterior tras el error. En Estudio aparecen objetivo e intención, con la cámara apagada. La etiqueta final aún está pendiente. |

## 6. Estudio, calidad y revisión

Repetir primero como **C** hasta el límite de permisos y después como **R** desde el inicio. El vídeo de Estudio requiere autorización específica y se guarda de forma privada solo al confirmar. No reutilizar fotogramas de Atención.

| Caso y campo | Entrada y acción | Resultado y recuperación esperados |
|---|---|---|
| E01 · intención | Sin selección, elegir una de las 20 situaciones y repetir desde una solicitud de refuerzo. | Una intención es obligatoria. En refuerzo, comprobar que coincide con la solicitud y que no se puede sustituir por otra. |
| E02 · participante | `p-001`, `P-12345678`, `P-01`, `P-123456789`, espacios y letras. | Mayúsculas, prefijo P- y de 3 a 8 dígitos. Un código excesivo no debe convertirse silenciosamente en otra persona. Corregir y verificar de nuevo la autorización. |
| E03 · consentimiento | `c-001`, `C-12345678`, prefijo incorrecto y 2 o 9 dígitos. Alternar **Autorización registrada** y modificar el código. | Requiere C- y de 3 a 8 dígitos. Al cambiar cualquiera de los dos códigos se desmarca la autorización. No activar la cámara con códigos incompletos o sin permiso. |
| E04 · región y lote | Sin especificar y cada departamento. Lote vacío, 0, 1, 1,5, 999 y 1000. | El código BO indica ubicación sin especificar. Solo enteros de 1 a 999. No inferir una variante lingüística a partir del departamento. |
| E05 · grabación | Denegar y conceder cámara. Encender, apagar y volver a encender. Grabar durante 3 segundos, repetir por menos de 0,5 segundos y dejar otra toma hasta la parada automática. | Encuadrar cara, torso y ambas manos. Sin micrófono. Recomendar 1–15 segundos. La grabadora se detiene a los 15 s, con tolerancia técnica de 0,5 a 16 s y máximo de 8 MiB en WebM o MP4. Descartar el borrador inválido. |
| E06 · borrador | Con la vista previa, cancelar una salida, descartar, volver a grabar y desconectar la red. Intentar guardar y reconectar. | No guardar hasta confirmar. La toma sigue en memoria mientras permanezca abierta la pantalla. Un guardado exitoso limpia códigos y autorización. Reintentar una subida interrumpida y comprobar una sola fila. |
| E07 · biblioteca | Actualizar, reproducir, editar intención y región de una toma sintética desde dos pestañas. Cancelar una vez. Probar eliminar y cancelar. | Participante, permiso y lote no se editan. Ante conflicto, cancelar, actualizar y revisar la versión reciente. Probar confirmación destructiva solo con un caso desechable en aislamiento. |
| E08 · análisis | Abrir la toma propia, verificar vídeo, analizar con MediaPipe. En pruebas controladas usar 4 y 5 fotogramas, manos al 69 % y 70 %, encuadre al 69 % y 70 %. | El umbral exige simultáneamente 5 fotogramas y al menos 70 % en manos y encuadre. El movimiento es informativo. Un fallo de descarga o huella impide revisar ese vídeo. |
| E09 · decisión | Como C intentar llegar a una decisión. Como R usar tres tomas diferentes para aprobar, pedir repetición y rechazar. | C no aprueba. R debe reproducir y revisar configuración de manos, orientación, movimiento, expresión y significado. No aprobar una captura insuficiente. La misma decisión no debe registrarse dos veces. |
| E10 · glosa y permiso | Glosa vacía, espacios, ` hola `, 64 y 65 caracteres. Probar con y sin la confirmación de autorización de entrenamiento, o su equivalente sintético. | Solo permitir aprobación tras control suficiente y permiso. Se recortan espacios y se normaliza la glosa a mayúsculas. Diferenciar permiso de grabación de permiso de entrenamiento. |
| E11 · motivo | Probar visibilidad de manos, encuadre, significado, variante, autorización y otro motivo en tomas separadas. | Repetición o rechazo guardan motivo. No incorporar esas tomas al dataset. Si se requiere otra toma, volver al estudio, verificar el permiso y registrar otra grabación. |
| E12 · priorización | Alternar **Priorizar esta página** y orden original. Avanzar tras 100 entradas y regresar. Probar sin informe, sin historial y con casos ambiguos. | Indicar qué revisión y versión sustentan la prioridad. No priorizar personas reservadas para validar o probar. Si falta evidencia, conservar el orden. Ordenar no emite decisiones. |

## 7. Datasets, entrenamiento y mejora incremental

| Caso y campo | Acción y datos | Resultado y recuperación esperados |
|---|---|---|
| D01 · versión | Como R, intentar crear sin tomas aptas, con una selección válida, con la misma selección de nuevo y con más de 10 000 registros simulados. | Una sola versión por selección idéntica. Solo tomas aprobadas con permiso y calidad suficiente. El tope es 10 000. Para errores, actualizar antes de repetir. |
| D02 · exportación y retirada | Descargar JSON y comparar dos versiones. Corregir una toma de un conjunto desechable. | Cada persona permanece en un solo grupo entre versiones. El 80/10/10 es un objetivo. Verificar 138 valores por fotograma, sin vídeo. La versión afectada aparece retirada y deja de poder descargarse. Gestionar aparte cualquier copia exportada. |
| D03 · cobertura | Cambiar Dataset, actualizar, buscar seña, combinar con departamento, limpiar filtros. Probar metas de 5, 10, 20 y 50. | Recalcular totales y brechas. BO no cuenta como departamento. En las comparaciones de modelos se utiliza el conjunto correspondiente, sin arrastrar un filtro visual de la tabla. |
| D04 · participantes | Comparar códigos y grupos entre versiones, desplegar siguientes 50 y comprobar una muestra pequeña. | Ninguna persona en dos grupos. Si cambia su código, detener la validación y corregir el origen, pues el sistema no puede identificar automáticamente duplicados de identidad. |
| D05 · variantes | Abrir una glosa y región. Escribir `variante a`, 32 y 33 caracteres. Guardar, editar desde otra pestaña y retirar la etiqueta dejando el campo vacío. | Etiqueta normalizada para la versión correcta. Una edición desactualizada no pisa la más reciente. BO requiere primero precisar la región. **Ver más tomas** amplía de 25 en 25. |
| D06 · modelos | Comparar clasificadores en el mismo dataset, cambiar de versión y repetir con un grupo de prueba incompleto. | Contrastar aciertos y F1 macro para las mismas personas. Si el coste impide calcular vecino más cercano, mostrar la omisión. No reutilizar cifras de una versión anterior. |
| D07 · aprendizaje | Seleccionar Sin base y luego una versión anterior. Cambiar meta por seña y calcular prioridades. | Distinguir glosas nuevas, retrocesos y casos sin evidencia. Recalcular al cambiar la base o meta. Ausencia de medición no significa ausencia de errores. |
| D08 · refuerzo | Elegir seña por reforzar y situación para grabar. Cambiar de seña y verificar que se borra la situación. Probar una solicitud sintética y una real autorizada. | En simulación se bloquea la apertura de una solicitud real. En el recorrido permitido se verifica la versión y la persona antes de cámara y guardado. Si la persona está reservada para validación o prueba, elegir otra. |
| D09 · objetivo | Alternar Experimento del laboratorio y Turno con vocabulario básico. Probar sin cubrir el vocabulario requerido. | El piloto incompleto no entra en cola. El resultado experimental conserva su identificación y no activa la cámara. |
| D10 · pesos | Desde cero y luego desde una revisión compatible anterior. Retirar la base en el entorno de prueba antes de encolar. | Solo aceptar bases vigentes y compatibles. Si cambia la selección, volver a comprobar las opciones de memoria. Sin base no se ofrece reutilización de tomas. |
| D11 · memoria y épocas | Probar Todas y Memoria representativa. Presupuesto por seña vacío, 0, 1, 1,5, 64 y 65. Épocas vacías, 0, 1, 1,5, 30 y 31. | Presupuesto de 1–64 y épocas de 1–30, ambos enteros. Con diagnóstico compatible, verificar reparto adaptativo. Sin diagnóstico, reparto uniforme. Preservar todos los ejemplos nuevos y los grupos de evaluación. |
| D12 · cola | Poner en cola, pulsar dos veces, actualizar, cancelar un trabajo de prueba y revisar historial reciente y anterior. Ejecutar otro con el proceso de entrenamiento disponible. | Un trabajo activo por el ámbito permitido. Diferenciar espera, ejecución, éxito, fallo, cancelación y retirada. Si no hay ejecutor, dejar el paso bloqueado. Un trabajo en cola no acredita entrenamiento. |
| D13 · resultados | Descargar ONNX y etiquetas con métricas JSON. Comparar la huella, el orden de salidas, errores por glosa y la revisión de origen. | Bloquear descarga retirada o con huella distinta. Comparar duración, CPU y memoria solo con el mismo equipo, conjunto y política de medición. No extrapolar un ahorro de ejemplos a un ahorro igual de tiempo. |
| D14 · rendimiento | Elegir `comparison.json` y los archivos ONNX de teacher, control, student, int8 y control-int8. Probar archivo ausente, modelo de otro dataset y cancelación. | Exactamente seis archivos, manifiesto de hasta 512 KiB y cada ONNX de hasta 4 MiB. Verificar huellas y versión. Mostrar arranque, p50, p95, coincidencias y pérdidas. Descargar solo un informe vigente. |
| D15 · diálogos | Cambiar pregunta anterior y mensaje confirmado de prueba. Usar texto vacío, negación, cambio de tema, 120 y 121 caracteres. Alternar ejemplos. | La cola de aclaraciones usa solo los ejemplos sintéticos predefinidos. El texto libre no entra al archivo. Registrar cuándo una ambigüedad pide aclaración. |
| D16 · aclaraciones | Elegir intención vacía, incorrecta y compatible. Aprobar, excluir y reabrir. Intentar descargar sin aprobados y con una sola aclaración aprobada del nivel 3. | Impedir exportar selecciones incompletas. Comprobar que el JSON contiene identificadores y decisiones sintéticas. Si se bloquea el almacenamiento, advertir que se perderá la selección. |

## 8. Banco de evaluación y referencia central

| Caso y campo | Acción | Resultado esperado |
|---|---|---|
| B01 · reserva | Fijar banco, guardar manifiesto, reabrirlo en otra sesión autorizada y probar un JSON corrupto, distinto o mayor de 4096 bytes. | Aceptar solo el contenido y cohorte vigentes. El manifiesto permite verificar el banco sin copiar sus vídeos. |
| B02 · revisiones | Probar selección vacía, dos modelos idénticos, otra cohorte y una persona de prueba presente en el entrenamiento de un antecesor. | No comparar en esas condiciones. Repetir con revisiones disponibles de huellas distintas y con las mismas tomas de prueba. |
| B03 · desglose | Comparar r5 con r6. Agrupar por nivel, departamento, participante y seña. Descargar el informe. | 126 → 131 sobre 132, seis ganancias y una pérdida en HOLA. Debe bloquear la promoción aunque suba el total. |
| B04 · presupuesto | Repetir con menos de tres personas por glosa, menos del 80 % de aciertos, menos de 30 inferencias, p95 mayor que 33 ms o memoria medible mayor que 64 MiB. | Cada infracción independiente bloquea la promoción. La suma de búferes y memoria lineal no mide el consumo total de la PWA. |
| B05 · vigencia | Comparar r5 con r7. Retirar una revisión o cambiar de cuenta antes de confirmar. Cancelar y repetir con la revisión válida. | No aceptar evidencia obsoleta. En simulación la revisión válida alcanza 132 de 132. La aprobación requiere confirmación. |
| B06 · conflicto y reversión | Confirmar simultáneamente desde dos pestañas. Recargar el banco, volver a r5 y descargar historial. Volver a intentar con el destino retirado en una copia de prueba. | Solo un cambio para la misma revisión inicial. Debe persistir el historial de promoción y reversión. Si el destino ya no es apto, conservar la referencia vigente. |

## 9. Registro y distribución gradual

| Caso | Pasos y datos de prueba | Resultado esperado |
|---|---|---|
| R01 · titular y alcance | Fijar el banco de la cuenta A, abrirlo desde otra sesión de A y desde B. Deshabilitar la revisión en el entorno aislado. | La cuenta B no ve el registro de A. Sin el permiso de revisión se bloquean tanto la lectura como los cambios. |
| R02 · transición inicial | Promover r7, cancelar primero y confirmar después. Recargar y abrir el mismo banco. | Se conserva una sola promoción. La referencia es r7 y la etapa inicial es 10 %. Atención continúa con v4. |
| R03 · reparto | Probar grupos 0, 9, 10, 49, 50 y 99 en las etapas 0, 10, 50 y 100 %. Recargar y volver a abrir el navegador. | Solo entran grupos menores que la etapa. Se conserva el número en el mismo navegador con almacenamiento disponible. |
| R04 · nivel | Con r7 pedir Profesiones y ver las faltantes. Repetir con cada una de las 42 básicas ausente en cada rama. | r7 ofrece Básico y enumera 11 faltantes para Profesiones. Si falta una básica se rechaza la prueba de cualquier nivel. |
| R05 · presupuesto | Variar memoria, hilos y ahorro de datos. Para cada perfil probar tamaño, memoria y p95 en el límite y apenas por encima. | Ahorro permite 1 MiB, 32 MiB y 16 ms. Estándar permite 2, 48 y 25. Alto rendimiento permite 4, 64 y 33. Un exceso bloquea el ensayo. |
| R06 · ejecución | Pulsar Probar en este dispositivo. Contar solicitudes de pesos, interrumpir otra prueba y repetir sin red. | Se descarga solo la revisión asignada tras comprobar la etapa. Al finalizar se muestran tomas, memoria y p95. Un ensayo interrumpido no habilita la cámara. |
| R07 · pausa | Ampliar a 50 %, pausar, comprobar que desaparece Probar y reanudar. Intentar saltar del 10 al 100 %. | La pausa conserva la referencia. Se reinicia al 10 %. El servidor impide saltar etapas. |
| R08 · conflicto | Confirmar en dos navegadores desde la misma versión. Interrumpir la respuesta del primer cambio y actualizar el banco. | El segundo intento obsoleto se rechaza. El historial resuelve la incertidumbre sin repetir el cambio. |
| R09 · retirada | Retirar la candidata o la base antes de probar o revertir en una copia desechable. Repetir con el banco retirado. | No se ejecutan pesos retirados. Una candidata retirada permite volver a una base vigente. Se bloquea la reversión a un destino retirado y el acceso al banco retirado. |
| R10 · trazabilidad | Descargar historial tras promover, ampliar, pausar, reanudar, ampliar dos veces y revertir. Revisar referencia y etapas. | La secuencia es 10, 50, 0, 10, 50, 100 y 0 %. Queda r5. El archivo contiene huellas y eventos sin vídeos, vectores ni códigos personales. |

## Cobertura comprobada y pruebas pendientes

Corte de QA sobre la rama de aprendizaje incremental, a partir de `2af8b9e8`. La tabla señala **qué parte** de los casos se ejecutó. Para cerrar un recorrido de punta a punta falta comprobar los traspasos entre las pantallas con la misma sesión, la persistencia real y el cierre en el dispositivo. Una prueba de componente que pasa no cierra todas las combinaciones de su fila.

| Casos | Evidencia en navegador | Pendiente de comprobar |
|---|---|---|
| A01–A07 | Formulario de ingreso con correo y contraseña inválidos, cambio de cuenta y cuatro destinos simulados. Se verificó además la cancelación al salir de una toma o con un borrador y la limpieza de las aclaraciones al cerrar sesión. | Login real, navegación del servidor Next.js, salida con trabajo pendiente, instalación y actualización en equipos físicos. |
| T01–T11 | Apertura y cierre simulados. Propuesta vacía o con espacios, descarte y tope de 500 en propuesta y respuesta. Bloqueo de la guía con borrador. | Escrituras concurrentes, notas, cámara real, dictado, cambios de motor y reproducción gráfica. |
| G01–G08 | Negación, corrección, teclado, intérprete, contexto, error al guardar, nueva explicación y comprensión. Se comprueban cuatro mensajes de personal y ausencia del texto local de seguimiento al finalizar el ejemplo. | Prueba con personas usuarias de LSB, cámara e intérprete, además de lectura real del historial. |
| H01–H04 | Filtros, límites con Unicode, medianoche boliviana, páginas, estados, dos cuentas simuladas, conversación y conflicto de reapertura. | Verificar el aislamiento mediante RLS con dos sesiones reales y la sincronización con Atención. |
| L01–L06 | Plan con 20 intenciones, límites numéricos, lotes, bloqueo de duplicados e importación errónea. Catálogo con evidencia válida y retirada, prioridad fija, exportación e importación de ficha y paso a Estudio. | Comprobar cada referencia internacional y enlaces externos. Repetir con membresías y versiones reales autorizadas. |
| E01–E12 | Permisos, códigos, lote, reinicio de la autorización, cámara denegada, análisis simulado, visor de calidad sin decisión y orden de prioridad con cinco escenarios. | Archivo real, pausa de la PWA, subida parcial, concurrencia, umbrales de MediaPipe real y decisiones lingüísticas en una cuenta habilitada. |
| D01–D16 | Guion contrastado con el código y pruebas de panel independientes. | Cadena completa desde una grabación autorizada hasta un trabajo procesado por PyTorch y descarga del modelo derivado. |
| B01–B06 | El ensayo integrado con PostgreSQL en memoria y ONNX real verificó r5, r6, r7, vigencia, concurrencia entre pestañas y reversión con datos sintéticos. | Repetir la aceptación con una versión autorizada, dispositivos físicos y muestras de personas nuevas. |
| R01–R10 | Se ejecutaron la migración en PGlite, las comprobaciones de permisos, los perfiles, la regresión de HOLA, la pausa y la reversión. El ensayo de dos pestañas usa solicitudes secuenciales desde la misma referencia anterior. | Dos sesiones remotas simultáneas, corte de red durante la confirmación y tiempos con equipos físicos y datos lingüísticos reales. |

**Supabase QA**. Se aplicó la migración `20261227190537`. Se verificaron RLS, bloqueo de acceso directo, permisos de la función y registro vacío. No se realizaron promociones remotas en esta ronda.

**Entorno de los ensayos de interfaz**. Chromium 138 en Linux a 1440 y 390 píxeles de ancho. El ancho menor usó emulación táctil. La sesión y los accesos auxiliares a Supabase se simularon. El registro usó PostgreSQL local. Las dependencias de cámara y ONNX no ejercitadas en guía y catálogo se excluyeron del empaquetado local y se resolvió una sola copia de React.

Para repetir el subconjunto de interfaz, usar Node.js 24, las dependencias de la aplicación, `esbuild`, `@electric-sql/pglite` 0.3.14 y `playwright-core` disponibles para Node. Ejecutar desde `apps/web` con la variable de entorno `CHROMIUM` apuntando al ejecutable local de Chromium. Los guiones usan adaptadores de prueba y no necesitan credenciales.

```bash
node qa/login-fields.mjs
node qa/turn-guide.mjs
node qa/attention-catalog.mjs
node qa/active-review.mjs
node qa/studio-access.mjs
node qa/history-fields.mjs
node qa/workspace-exit.mjs
pnpm copy:onnxruntime-wasm
node qa/registry-permissions.mjs
node qa/model-delivery.mjs
node qa/evaluation-bank.mjs
node qa/neural-panel.mjs
node qa/visual-requests.mjs
```

## Brechas de interacción y decisión de salida

| Prioridad | Hallazgo y consecuencia | Cambio o criterio de cierre |
|---|---|---|
| Alta · permisos | En la versión de partida un capturista podía interpretar la ausencia de datos como falta de grabaciones. | La revisión de QA separa Calidad de Revisión y oculta Datasets y Entrenamiento a quien carece del permiso. Verificar el mismo resultado en el servidor. |
| Alta · identidad | Un código demasiado largo podía quedar recortado y asociar una toma a la persona equivocada. | La revisión de QA conserva el valor inválido, informa qué corregir y bloquea la cámara. Confirmar con teclado móvil y pegado. |
| Alta · comunicación | Una propuesta vacía podía ofrecer un botón sin efecto. | La revisión de QA bloquea la confirmación y ofrece escribir o descartar. Conservar siempre la alternativa escrita y el acceso a ayuda humana. |
| Alta · transferencia de tareas | Las tomas pertenecen a su titular. Un revisor distinto no puede asumir automáticamente la revisión de otra cuenta. | Para una revisión independiente hace falta definir asignación autorizada, alcance del consentimiento y trazabilidad. Mientras tanto usar el flujo del titular habilitado. |
| Alta · trabajo pendiente | Un cierre de sesión, una salida del panel o la pérdida de conectividad pueden interrumpir el guardado. | Se agregó el aviso al cerrar sesión y al salir del estudio por el menú. Repetir A07 y E06 ante cierre del navegador y expiración de sesión. |
| Media · resultados de simulación | Las decisiones de aclaraciones sintéticas se guardan por versión de catálogo y modelo en la sesión de la pestaña. | El cierre de sesión explícito limpia esas decisiones. Probar el cambio de cuenta por vencimiento de la sesión. |
| Media · cobertura | Un buen resultado agregado puede ocultar una pérdida básica, una variante sin representar o un teléfono lento. | Revisar cada glosa y región, conservar una vía de respuesta escrita y obtener mediciones reales antes de extender la distribución. |

**Criterio para detener la salida**. Una pérdida de consentimiento, un dato de otra cuenta, un guardado duplicado, una propuesta que se confirma sin revisión, la pérdida de una glosa básica o un flujo sin alternativa accesible bloquean el paso a uso real. Registrar el caso, conservar evidencia sin datos personales, corregir y repetir el recorrido completo con el rol afectado.
