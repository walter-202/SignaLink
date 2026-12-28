# Guion de pruebas de extremo a extremo por rol

**Objetivo de aceptación**. Una persona puede hacerse entender, revisar lo que se va a guardar, pedir otra explicación y salir con el siguiente paso claro. Una nueva revisión del modelo debe conservar esas posibilidades aunque falle la cámara o falten recursos.

[Manual de usuario](../manual-usuario.md) · [Arquitectura](../architecture/README.md) · [Banco LSB](../architecture/entrenador.md#banco)

<a id="empresa"></a>
## Institución, atención, derivación y control

[Mapa de decisiones](../architecture/figures/AC-institucion.svg) · [Manual](../manual-usuario.md#institucion)

En `apps/web` usa las dependencias de la aplicación y, para las pruebas aisladas, `@electric-sql/pglite@0.3.14`, `esbuild@0.25.12` y `playwright-core@1.56.1`. Define CHROMIUM con la ruta de Chromium. Usa una carpeta de evidencia vacía fuera del repositorio.

```sh
node qa/enterprise-domain.mjs
node qa/enterprise-perf.mjs
node qa/enterprise-db.mjs
SIGNALINK_EVIDENCE_DIR=/tmp/evidencia-empresa node qa/enterprise-flow.mjs
node qa/collaboration-db.mjs
```

Entre capturas se comprueban el menú con Escape y retorno de foco en móvil, contraer y expandir en escritorio, filtrar inactivos, búsqueda sin acentos, cancelar una edición, desactivar la navegación de cámara, fechas invertidas y exportación con lista vacía. Consulta [arquitectura de la interfaz](../architecture/interfaz.md).

Cada tamaño comienza con datos nuevos. El guion produce un JSON por ancho con ruta, rol, título y rectángulo del control junto con un JPEG por paso. Ejercita los componentes y las migraciones en PostgreSQL local. Simula identidad, transporte de Supabase y navegación de Next. Omite instalación PWA, escena 3D y carga de modelos. No acredita sesiones remotas, cámara física, concurrencia en red ni despliegue.

| Pasos | Recorrido y comprobación |
| --- | --- |
| 01–08 | Administración registra la organización, comprueba Inicio y menú, crea Sur, departamento, ventanilla y dispositivo. Vincula funcionario de Central, supervisor de Sur y auditor. |
| 09–13 | Configura horario, portal y cámara apagada. Publica Reposición de tarjeta con requisito, frase y recurso HTTPS. |
| 14–17 | El funcionario recibe el portal y no tiene Administración. Comprueba la política en atención libre, selector de canal y guía de turno. Se recarga la guía sin guardar una consulta para retomar el mismo caso. |
| 18–23 | Selecciona trámite, lee requisitos y revisa el borrador. Envía el mensaje y deriva a Sur. El segundo envío queda inhabilitado. |
| 24–27 | Sur recibe el aviso sin el mensaje y confirma resolución. Central finaliza y localiza el trámite en Historial. |
| 28–32 | El administrador consulta actividad y seguimiento, exporta y comprueba que el CSV incluya el trámite y omita el mensaje. Auditoría ve la resolución y recibe un bloqueo en /administracion. Al final el administrador rehabilita la cámara y el funcionario recupera la opción. |

La prueba SQL separada usa dos organizaciones, tres sedes y seis cuentas. Comprueba aislamiento, baja, restricciones de acceso, referencias ajenas, cambios con revisión desactualizada y trámites desactivados. Antes de un piloto, validar con cuentas autorizadas en QA remota, dos sesiones concurrentes, un teléfono físico y el ciclo de actualización de la PWA.

## Ventanilla y servidor de QA

| Caso | Pasos y resultado esperado | Evidencia que conservar |
| --- | --- | --- |
| Oficina privada | Abrir un caso nuevo en Orientación general. Elegir Consulta sobre un contrato. Abrir Elegir canal y escribir una pregunta sin datos personales. Mostrar, comprobar con la persona y borrar. Volver a abrir y comprobar que el campo está vacío. | Pantalla compartida sin notas, pregunta de prueba y ausencia de un nuevo mensaje automático. Comprobar aparte que se conservó el tipo de trámite. |
| Oficina pública | Elegir Usar señas. Verificar cámara apagada. Cambiar a Pedir intérprete. El personal explica que gestionará el contacto por separado. Pasar a la guía de turno si corresponde. | Capturas de las dos decisiones y del retorno sin reserva automática. |
| Borrador | Escribir una respuesta y añadir una frase. Con 500 caracteres no debe sobrescribir el texto. La selección de canal se bloquea mientras haya trabajo pendiente. | Borrador conservado, aviso y botón deshabilitado. |
| Administración | Con personal sin membresía o grabador no aparece Probar servidor. Con revisor habilitado, ejecutar la prueba sin cuerpo. Simular ausencia del servidor y versión incorrecta. | Captura de clases y latencias. Comprobar que no se muestra el índice. Verificar 403 sin permisos, 400 con contenido, 503 sin configuración y 502 por versión. |

La prueba automatizada cubre el canal y borradores con persistencia en memoria, y el servidor local con identidades simuladas. El cambio de tipo con persistencia real, las políticas de cada institución, permisos físicos y la conectividad desde una sede requieren un ensayo aparte. [Comandos de reproducción](../../services/inference/README.md).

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
| C · captura | Igual a L, con afiliación en `studio_members` y sin `can_review` | Ve Catálogo, Estudio, Calidad y Tareas. Gestiona sus tomas, asigna tareas y retira permisos. No tiene Recibidas, Datasets ni Entrenamiento. |
| R · revisión | Igual a C, con `can_review`, en la misma cohorte que C | Ve Revisión, Tareas con Recibidas, Datasets y Entrenamiento. Solo decide sobre tomas ajenas asignadas. Crea versiones de sus propias tomas autorizadas y aprobadas por otra cuenta. |
| R2 · revisión adicional | Otra cuenta activa con el mismo perfil que R | Sirve para comprobar el aislamiento de tareas de C asignadas a R y para revisar una toma creada por R. |
| Proceso de entrenamiento | Ejecutor de QA configurado aparte | Consume trabajos en cola. No se inicia sesión como proceso desde el navegador. |

La persona atendida, la participante que autoriza una toma y quien interpreta LSB intervienen sin un permiso técnico implícito. La marca `synthetic_qa` separa datos simulados y reales. Ensayar **C → R** para el envío y la decisión. Ensayar **R → R2 → R** para que R pueda crear la versión después de una aprobación independiente. Nunca compartir credenciales ni enviar el video fuera de la aplicación.

<a id="capturas"></a>
## Cómo seguir las capturas

En el recorrido visual de Biblioteca, abre el HTML sin conexión o consulta el PDF. Compara el mismo paso en escritorio y celular. Localiza el control señalado, reproduce la acción y contrasta el resultado con la siguiente pantalla. Los identificadores de imagen son independientes de los códigos de caso de las tablas. Por ejemplo, la captura T04 documenta la negación de G02.

| Capturas | Ruta y decisiones que documentan | Casos relacionados |
|---|---|---|
| T01–T15 | Atención → canal → guía de turno → corregir → responder → recuperar un envío fallido → pedir ayuda → confirmar comprensión → finalizar. | T01–T11 y G01–G08 |
| H01–H07 | Historial → búsqueda y filtros → recuperar la lista → detalle → conversación → reabrir → resolver un conflicto. | H01–H04 |
| E01–E05 | Estudio → completar datos → comprobar autorización → pedir cámara → manejar el permiso denegado. | E01–E05 |
| 01–03 | Ingreso de captura → Estudio → resultado de calidad de una toma sintética preparada. | E07–E08 |
| 04–09 | Otra cuenta abre Recibidas y obtiene el código. El titular selecciona una toma, verifica los dos permisos y comprueba Enviadas. | C01–C04 |
| 10–14 | El revisor abre la toma, reproduce, escribe la glosa y confirma. El titular comprueba el resultado. | C05–C07 |
| 15–17 | En tareas distintas, pedir repetición, consultar el motivo y rechazar otra toma. | C08 |
| 18–19 | Retirar el permiso con una decisión abierta y comprobar que se cierra el acceso. | C09 |
| M01–M09 | Banco LSB → comparar → detectar la pérdida de HOLA → promover otra revisión → probar un nivel → revertir → consultar el historial. | B01–B06 y R01–R10 |

Cada captura documenta un estado de la interfaz. Para acreditar persistencia se requiere además una lectura posterior. Para acreditar una denegación se debe comprobar que no haya cambiado el registro ni se haya habilitado el acceso al archivo.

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

Repetir como **C** y **R** con grabaciones distintas. El vídeo de Estudio requiere autorización específica y se guarda de forma privada solo al confirmar. No reutilizar fotogramas de Atención.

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
| E09 · resultado | Como C y R, abrir una toma propia insuficiente y otra apta. | Calidad o Revisión muestra el resultado técnico. Solo la apta con análisis vigente y sin decisión o asignación pendiente puede enviarse. Ningún titular puede aprobar su toma. |
| E10 · acceso a tareas | Usar **Ir a Tareas** desde una toma apta. Repetir sin tomas disponibles. | Se abre la pestaña Tareas. Cuando no hay tomas para asignar, **Comprobar calidad** permite regresar a Calidad o Revisión. |
| E11 · decisión recibida | Tras C07 y C08, volver a abrir la toma del titular y consultar **Enviadas**. | Comprobar que el estado y la glosa o el motivo se corresponden con la misma revisión. Una devolución exige una captura nueva. |
| E12 · priorización | Alternar **Priorizar esta página** y orden original. Avanzar tras 100 entradas y regresar. Probar sin informe, sin historial y con casos ambiguos. | Indicar qué revisión y versión sustentan la prioridad. No priorizar personas reservadas para validar o probar. Si falta evidencia, conservar el orden. Ordenar no emite decisiones. |

### 6.1. Colaboración entre cuentas

![Tareas, consentimiento y aprobación independiente](../architecture/figures/Z-colaboracion.svg)

Usar perfiles separados. Preparar cuatro WebM sintéticos distintos para aprobación, devolución, rechazo y retiro pendiente. Para el ensayo de versiones, preparar dos tomas más del titular R. Mantener las cuentas en simulación. No incluir los códigos privados en el informe.

| Caso | Acción en Laboratorio → Tareas | Comprobación y respuesta ante fallos |
|---|---|---|
| C01 · permisos | Abrir como C, R y R2. En R usar **Recibidas → Mostrar código → Copiar → Ocultar código** y repetir. Comprobar la copia manual si falla el portapapeles. | C solo tiene Asignar toma y Enviadas. R recibe un código estable de 36 caracteres con guiones. R2 no ve sus tareas. La bandeja no publica una lista de cuentas. |
| C02 · destinatario | Seleccionar **Toma para revisión** y pegar **Código del revisor** vacío, parcial, propio de R para una toma de R, de otra cohorte y finalmente válido. | Impedir asignar al titular. Verificar que un código no admitido no origine un envío. Confirmar la identidad por un canal privado. Comprobar el permiso registrado con el participante correcto. |
| C03 · alcance | Intentar asignar sin permiso de compartir. Marcarlo, activar entrenamiento, cambiar de toma o código. Repetir desmarcando compartir. | La casilla de entrenamiento requiere permiso de revisión externa. Los dos permisos se reinician al cambiar de toma o código. Verificar **Solo revisión lingüística** y después el permiso adicional simulado. |
| C04 · envío | Pulsar **Asignar tarea**. Probar doble toque y fallo de conexión antes del envío. Consultar **Enviadas → Actualizar** antes de repetir. | Una tarea pendiente por análisis. Si la operación falló antes de guardarse, R sigue sin acceso. Si falló la recarga tras guardar, actualizar sin duplicar. |
| C05 · privacidad | R pulsa **Actualizar → Abrir toma**. Comparar la bandeja con Enviadas. Repetir con un archivo de igual longitud y distinta huella. Probar R2 y una cuenta de revisión deshabilitada. | Solo R habilitado descarga la toma asignada y pendiente. El listado de R omite códigos de participante y consentimiento. Validar tamaño y SHA-256 antes de mostrar video. Ante error, bloquear decisión y actualizar. |
| C06 · reproducción | Reproducir, interrumpir, ocultar la pestaña, volver a abrir y reproducir hasta el final. Intentar confirmar sin marcar **He revisado la toma**. | La PWA cierra el reproductor al ocultar la pestaña. Exige el final de reproducción y la casilla. La base verifica apertura y confirmación declarada. Ningún evento técnico demuestra atención o comprensión. |
| C07 · aprobación | Comprobar configuración de manos, orientación, movimiento, expresión y significado. Probar **Glosa LSB** en blanco, espacios, ` hola `, 64 y 65 caracteres. En **Observación opcional**, probar 0, 240 y 241. Usar **Aprobar glosa → Volver a editar → Aprobar glosa → Confirmar decisión**. | Glosa de 1 a 64 caracteres, sin espacios exteriores y en mayúsculas. La observación admite hasta 240 sin datos personales. Solo una decisión. C consulta **Aprobada** en Enviadas. R pierde acceso al video. |
| C08 · devolución y rechazo | Probar sin motivo y después con Visibilidad de manos, Encuadre, Significado incorrecto, Variante por confirmar, Sin autorización y Otro motivo. Usar **Solicitar otra toma** y **Rechazar** en tareas separadas. Confirmar cada una. | Sin motivo no se guarda. C lee **Repetición solicitada** o **Rechazada**, el motivo y la observación. Ambas quedan excluidas. Una nueva solicitud exige otra toma y control de calidad. |
| C09 · retiro pendiente | Dejar a R en la confirmación. C usa **Enviadas → Retirar consentimiento**, cancela y luego usa **Confirmar retiro**. R intenta confirmar y actualiza. | C ve **Consentimiento retirado**. Se impiden nuevas lecturas y decisiones. La tarea desaparece de Recibidas. Reasignar solo con permiso renovado y comprobar que la nueva tarea tiene otro identificador. |
| C10 · cambio de versión | Con una tarea pendiente, cambiar la etiqueta de la toma en el entorno aislado. Intentar abrir y decidir desde la vista anterior. | El titular ve **Sin vigencia**. La tarea previa pierde acceso. Revisar el nuevo análisis antes de asignar. |
| C11 · versión y retiro | R envía dos tomas a R2, una solo para revisión y otra con entrenamiento simulado. R2 aprueba ambas. R crea una versión, encola un trabajo y retira el permiso de la segunda. | Solo la segunda integra la versión. Tras el retiro, el conjunto y el trabajo dependiente quedan retirados. Ningún permiso da a R2 la biblioteca de R. Verificar por separado las copias ya exportadas. |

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

La tabla distingue la cobertura ejecutada de las combinaciones pendientes. El mapa contiene **55 pasos y 110 capturas**. Los escenarios de colaboración empiezan con vídeos sintéticos ya guardados y resultados técnicos preparados. Las cuentas ficticias A y B del mapa de colaboración representan a C y R de este guion, respectivamente. La tercera cuenta del ensayo de aislamiento representa a R2.

| Casos | Evidencia en navegador | Pendiente de comprobar |
|---|---|---|
| A01–A07 | Formulario de ingreso con correo y contraseña inválidos, cambio de cuenta y cuatro destinos simulados. Se verificó además la cancelación al salir de una toma o con un borrador y la limpieza de las aclaraciones al cerrar sesión. | Login real, navegación del servidor Next.js, salida con trabajo pendiente, instalación y actualización en equipos físicos. |
| T01–T11 | Apertura y cierre simulados. Propuesta vacía o con espacios, descarte y tope de 500 en propuesta y respuesta. Bloqueo de la guía con borrador. | Escrituras concurrentes, notas, cámara real, dictado, cambios de motor y reproducción gráfica. |
| G01–G08 | Negación, corrección, teclado, intérprete, contexto, error al guardar, nueva explicación y comprensión. Se comprueban cuatro mensajes de personal y ausencia del texto local de seguimiento al finalizar el ejemplo. | Prueba con personas usuarias de LSB, cámara e intérprete, además de lectura real del historial. |
| H01–H04 | Filtros, límites con Unicode, medianoche boliviana, páginas, estados, dos cuentas simuladas, conversación y conflicto de reapertura. | Verificar el aislamiento mediante RLS con dos sesiones reales y la sincronización con Atención. |
| L01–L06 | Plan con 20 intenciones, límites numéricos, lotes, bloqueo de duplicados e importación errónea. Catálogo con evidencia válida y retirada, prioridad fija, exportación e importación de ficha y paso a Estudio. | Comprobar cada referencia internacional y enlaces externos. Repetir con membresías y versiones reales autorizadas. |
| E01–E12 | Permisos, códigos, lote, reinicio de la autorización, cámara denegada, análisis simulado, visor de calidad sin decisión y orden de prioridad con cinco escenarios. | Archivo real, pausa de la PWA, subida parcial, concurrencia, umbrales de MediaPipe real y decisiones lingüísticas en una cuenta habilitada. |
| C01–C09 | Chromium ejecutó 19 pasos por ancho con dos perfiles, reproducción WebM, consentimiento, aprobación, devolución, rechazo y retiro durante la confirmación. Se probaron además el fallo al enviar y el bloqueo por huella incorrecta. | Dos sesiones auténticas independientes, descarga por la API de Storage, cámara y portapapeles físicos, validación lingüística con participantes autorizados. |
| C10–C11 | PGlite comprobó cambios de revisión, la exclusión de una toma aprobada solo para revisión y la retirada del conjunto y del trabajo dependiente. La prueba temporal de QA verificó la retirada de una versión. | Transacciones realmente simultáneas y verificación operativa de las copias que hayan salido del sistema. |
| D01–D16 | Guion contrastado con el código y pruebas de panel independientes. | Cadena completa desde una grabación autorizada hasta un trabajo procesado por PyTorch y descarga del modelo derivado. |
| B01–B06 | El ensayo integrado con PostgreSQL en memoria y ONNX real verificó r5, r6, r7, vigencia, concurrencia entre pestañas y reversión con datos sintéticos. | Repetir la aceptación con una versión autorizada, dispositivos físicos y muestras de personas nuevas. |
| R01–R10 | Se ejecutaron la migración en PGlite, las comprobaciones de permisos, los perfiles, la regresión de HOLA, la pausa y la reversión. El ensayo de dos pestañas usa solicitudes secuenciales desde la misma referencia anterior. | Dos sesiones remotas simultáneas, corte de red durante la confirmación y tiempos con equipos físicos y datos lingüísticos reales. |

### Qué se verificó en cada entorno

- **Supabase QA.** Se aplicaron las migraciones de registro `20261227190537` y colaboración `20261227192641`. El ensayo de colaboración usó funciones y tablas temporales con identidades ficticias y revirtió los datos de prueba. Se comprobaron asignación, consentimiento obligatorio, bloqueo de autoaprobación, exclusión del tercero, apertura previa, decisión única, creación de versión y retiro. El ensayo temporal no acredita sesiones reales de Auth, políticas de acceso a través de la API ni descargas remotas.
- **PostgreSQL local con PGlite.** Se aplicaron las migraciones sobre esquemas de prueba de Auth y Storage. Se comprobaron permisos por fila, roles, cohortes, solicitudes obsoletas y exclusión de tomas sin autorización de entrenamiento. La conexión serializa consultas. Dos solicitudes sobre la misma decisión prueban el rechazo de la segunda, sin medir concurrencia entre dos conexiones.
- **Chromium en Linux.** Se usaron componentes reales de la aplicación en escritorio y emulación táctil, con adaptadores para sesión, navegación y almacenamiento. El video se reprodujo en el navegador. La cámara y la evaluación lingüística real quedan pendientes. En Atención e Historial se simularon las respuestas del servicio.

<a id="trazabilidad"></a>
### Seguimiento de las mismas seis tomas

![De la captura al retiro](../architecture/figures/AB-trazabilidad.svg)

Ejecuta `qa/recording-lifecycle.mjs` desde la aplicación con las dependencias descritas más abajo. La base se crea en memoria con las migraciones del proyecto. Las cuentas A y B tienen permiso de revisión. A registra las muestras y gestiona el conjunto. B revisa cada muestra de A. C permanece sin acceso a los archivos. Las sesiones de navegador son independientes. Auth y el transporte de Storage se simulan.

| Pasos | Comprobación | Evidencia |
|---|---|---|
| 01–05 | Crear vídeo en Chromium sin audio. Calcular la huella del archivo recibido y contrastarla con la fila de cada toma. | Código de revisión, autorización, grabación, borrador y biblioteca. |
| 06–10 | El decodificador recibe el mismo WebM. El detector de prueba deriva puntos de su color. Se ejecutan extracción de características, métricas y reglas SQL del proyecto. | Revisión, calidad, permisos separados y envío. |
| 11–15 | La cuenta B necesita una asignación vigente. Se reproduce el vídeo hasta el final antes de aprobar. El acceso termina con la decisión. | Bandeja, reproducción, glosa artificial y confirmación consultada por A. |
| 16–19 | Crear y descargar la primera versión con esquema v2. Verificar seis huellas distintas, 138 valores finitos por cuadro y dos etiquetas por cada grupo de participantes. | Dataset, cobertura y participantes. |
| 20–22 | Calcular tres clasificadores de referencia en el navegador. El piloto permanece bloqueado. Solo el experimento parcial entra en la cola de QA. | Resultados, control de vocabulario, solicitud y trabajo en cola. |
| N01–N03 | Reclamar el trabajo, ajustar con dos muestras y medir las otras particiones por separado. Comparar las salidas de la red y ONNX Runtime Web antes de finalizar el trabajo. | Historial en curso, métricas y evolución por época. |
| N04–N05 | Verificar que B no puede descargar los pesos. Descargar ONNX y JSON como A. Contrastar bytes, huella, orden de clases y las seis salidas de la segunda ejecución en WASM. | Confirmación de SHA-256 y orden de glosas. |
| 23–24 | Retirar un permiso. Verificar que se deniegan nuevas lecturas del dataset y del modelo y que ya no queda el binario en la tabla local. Consultar el estado retirado del trabajo dependiente. | Confirmación y dataset retirado. |

Cada ancho comienza con una base nueva. Se capturan los pasos de la primera muestra y se repite el circuito con las otras cinco. Los informes `trace-1440.json` y `trace-390.json` permiten seguir las seis huellas de cada ejecución. Los resultados de color no se extrapolan a LSB. Por defecto el proceso Node de QA entrena una red auxiliar con ocho unidades tanh y un centro calculado solo sobre entrenamiento. La red exportada recibe [1, 30, 138] y devuelve dos logits. El ensayo exige una diferencia máxima de 0,001 y la misma decisión entre JavaScript y ONNX. Los colores separables pueden producir aciertos con confianza cercana al azar. El resultado no autoriza su uso en Atención.

Para probar el entrenador PyTorch en un equipo con los requisitos de model-lab/neural, usa un directorio de evidencia nuevo y ejecuta `SIGNALINK_QA_TRAINER=torch SIGNALINK_CAPTURE=1 node qa/recording-lifecycle.mjs`. Esa opción invoca worker.py con --simulation y el JSON temporal recién exportado. El trabajador calcula la paridad con ONNX Runtime CPU. El navegador vuelve a verificar las descargas. No se llama a un proyecto remoto.

**Distribución separada.** Las dos etiquetas de color no completan las 42 básicas. El ensayo `qa/evaluation-bank.mjs` usa otros tres grafos sintéticos con 132 ejemplos artificiales y el registro SQL local. Con SIGNALINK_EVIDENCE_DIR genera D01–D12 y los registros bank-1440.json y bank-390.json. El caso r6 pierde HOLA. La r7 permite ensayar 10 %, 50 %, pausa, reanudación, 50 %, 100 % y reversión. Ninguna etapa activa la cámara. Para evaluar el uso real falta repetir con MediaPipe sin sustitución, consentimiento verificable, evaluación lingüística y el trabajador neuronal conectado al entorno autorizado.

### Repetir los ensayos y generar la evidencia

Usar Node.js 24, las dependencias de la aplicación, `esbuild`, `@electric-sql/pglite` 0.3.14, `playwright-core` y FFmpeg con WebM y VP8. Ejecutar desde `apps/web` con `CHROMIUM` apuntando al ejecutable local. Estos ensayos locales no requieren credenciales.

```bash
export SIGNALINK_EVIDENCE_DIR="$(mktemp -d)"
node qa/collaboration-db.mjs
pnpm copy:onnxruntime-wasm
SIGNALINK_CAPTURE=1 node qa/recording-lifecycle.mjs
SIGNALINK_CAPTURE=1 node qa/collaboration-flow.mjs
node qa/evidence-turn-guide.mjs
node qa/evidence-history-fields.mjs
node qa/evidence-studio-access.mjs
node qa/evidence-models.mjs
```

Para repetir los ensayos complementarios desde el mismo directorio, ejecutar lo siguiente.

```bash
node qa/login-fields.mjs
node qa/turn-guide.mjs
node qa/attention-catalog.mjs
node qa/active-review.mjs
node qa/studio-access.mjs
node qa/history-fields.mjs
node qa/workspace-exit.mjs
node qa/registry-permissions.mjs
node qa/model-delivery.mjs
node qa/evaluation-bank.mjs
node qa/neural-panel.mjs
node qa/visual-requests.mjs
```

La opción `node qa/collaboration-db.mjs --transaction` comprueba en local y emite el SQL de la prueba temporal. El comando no se conecta a Supabase. El guion de interfaz con `SIGNALINK_CAPTURE=1` genera las 38 imágenes de colaboración y los índices `E2E-1440.json` y `E2E-390.json` con rol, acción, resultado y posición del control.

Los cuatro guiones `evidence-*.mjs` generan las otras 72 imágenes y sus índices para Atención, Historial, Estudio y Modelos. Cada ejecución completa requiere una carpeta nueva para evitar sobrescribir evidencia. Conservar el valor absoluto de `SIGNALINK_EVIDENCE_DIR` y volver a la raíz del repositorio en la misma terminal para reconstruir el mapa.

```bash
cd ../..
python3 docs/qa/recorrido.py --html
```

Para generar también `SignaLink-Recorrido-Visual.pdf`, ejecutar `python3 docs/qa/recorrido_pdf.py` en la misma terminal con ReportLab y las fuentes DejaVu Sans de Linux.

Abrir `SignaLink-Mapa-E2E.html` sin conexión. Verificar las ocho rutas, los dos tamaños y el foco de cada acción. La opción de captura de colaboración por sí sola cubre los pasos 01–19.

## Brechas de interacción y decisión de salida

| Prioridad | Hallazgo y consecuencia | Cambio o criterio de cierre |
|---|---|---|
| Alta · permisos | En la versión de partida un capturista podía interpretar la ausencia de datos como falta de grabaciones. | La revisión de QA separa Calidad de Revisión y oculta Datasets y Entrenamiento a quien carece del permiso. Verificar el mismo resultado en el servidor. |
| Alta · identidad | Un código demasiado largo podía quedar recortado y asociar una toma a la persona equivocada. | La revisión de QA conserva el valor inválido, informa qué corregir y bloquea la cámara. Confirmar con teclado móvil y pegado. |
| Alta · comunicación | Una propuesta vacía podía ofrecer un botón sin efecto. | La revisión de QA bloquea la confirmación y ofrece escribir o descartar. Conservar siempre la alternativa escrita y el acceso a ayuda humana. |
| Alta · revisión independiente | Una aprobación de otra cuenta no confiere a quien grabó acceso a Datasets. El código privado tampoco demuestra por sí mismo la identidad de una persona. | Verificar al destinatario por un canal de confianza. Probar C → R y R → R2 → R. Confirmar con dos sesiones reales que el retiro cierra lecturas y decisiones. |
| Alta · archivos ya cargados | Un retiro no recupera los bytes que ya recibió el navegador ni una exportación local. | Cerrar la toma, actualizar la bandeja, detener el uso y comprobar el protocolo institucional para las copias y modelos derivados. |
| Alta · trabajo pendiente | Un cierre de sesión, una salida del panel o la pérdida de conectividad pueden interrumpir el guardado. | Se agregó el aviso al cerrar sesión y al salir del estudio por el menú. Repetir A07 y E06 ante cierre del navegador y expiración de sesión. |
| Media · resultados de simulación | Las decisiones de aclaraciones sintéticas se guardan por versión de catálogo y modelo en la sesión de la pestaña. | El cierre de sesión explícito limpia esas decisiones. Probar el cambio de cuenta por vencimiento de la sesión. |
| Media · cobertura | Un buen resultado agregado puede ocultar una pérdida básica, una variante sin representar o un teléfono lento. | Revisar cada glosa y región, conservar una vía de respuesta escrita y obtener mediciones reales antes de extender la distribución. |

**Criterio para detener la salida**. Una pérdida de consentimiento, un dato de otra cuenta, un guardado duplicado, una propuesta que se confirma sin revisión, la pérdida de una glosa básica o un flujo sin alternativa accesible bloquean el paso a uso real. Registrar el caso, conservar evidencia sin datos personales, corregir y repetir el recorrido completo con el rol afectado.

## Regresión de cámara, entrenamiento y consulta institucional

Desde `apps/web`, en el entorno QA local con Chromium identificado por `CHROMIUM`, ejecuta las comprobaciones siguientes.

| Guion | Acción y resultado verificable |
| --- | --- |
| `node qa/camera-lifecycle.mjs` | Cancelar antes y durante la inicialización, provocar un error y finalizar normalmente. Una liberación por instancia y ninguna notificación de éxito tardía. |
| `CAMERA_QA=1 SIGNALINK_CAPTURE=1 node qa/turn-guide.mjs` | Abrir opciones avanzadas, denegar el primer permiso, reintentar con un flujo sintético y apagar. Verificar foco, fin de pistas y alternativa escrita a 1440 y 390 px. |
| `SIGNALINK_CAPTURE=1 node qa/neural-panel.mjs` | Enviar dos clics en la misma acción, comprobar un trabajo, cancelar y completar otro simulado. Bloquear bytes alterados, descargar los válidos y revisar memoria y regresiones. |
| `node qa/enterprise-db.mjs` | Contrastar tres alcances con seis identidades y comprobar que los contadores coinciden. Medir los bytes al cerrar 500 casos en PostgreSQL temporal. |
| `SIGNALINK_EVIDENCE_DIR=./evidencias node qa/enterprise-flow.mjs` | De alta a auditoría en ambos tamaños. Conservar las capturas y el índice de pasos fuera del repositorio. |

Los adaptadores simulan sesiones y transporte. No se usan datos de clientes, cámara física, entrenamiento remoto ni credenciales de producción.

## Sistema de diseño y regresión visual

Desde `apps/web` con las dependencias del guion institucional, define `CHROMIUM` con la ruta del ejecutable y `SIGNALINK_EVIDENCE_DIR` con una carpeta de salida fuera del repositorio. Para analizar accesibilidad define también `AXE_PATH` con la ruta local de `axe.min.js`. En QA se usaron Chromium 141 y axe-core 4.14.1. El guion indica explícitamente si se ejecutó sin axe.

1. Ejecuta `node qa/enterprise-design.mjs`. A 1440, 768, 390 y 320 px comprueba orden, paginación, búsqueda sin tildes, estado vacío, retorno del foco, asociación del error de fechas y contador del formulario. Este ensayo monta los componentes con datos fijos.
2. Compara los 16 PNG con lo esperado. El control automático reduce cada captura a 24 × 32 píxeles y compara los canales RGB. Falla si más del 2 % de los canales difiere en más de 12 unidades o si la altura varía en más de 4 px. Revisa también el texto y la legibilidad. Para un cambio intencional revisado, ejecuta `node qa/enterprise-design.mjs --update` y repite sin la opción. Conserva `qa/enterprise-design.json` con el cambio.
3. Ejecuta `node qa/enterprise-flow.mjs` con PostgreSQL aislado. Además de las 32 etapas comprueba cinco estados por tamaño. Las capturas adicionales son `form` (contador), `dates` (rango inválido), `page` (segunda página), `audit-filter` (búsqueda) y `empty` (sin coincidencias).
4. Para la aceptación en oficina, verifica fuentes y estilos de la compilación Next, navegación con lector de pantalla y teclado, PWA instalada con zoom y sesiones reales. Las comprobaciones automáticas cubren los componentes ensayados y no certifican conformidad de toda la aplicación.


## Prueba local de ventanilla, lectura y movimiento

Desde `apps/web`, usa Node 24, las dependencias web, esbuild, playwright-core, un Chromium con WebGL 2 y el GLB V5.32 junto a su manifiesto en `public/avatars`. Define `CHROMIUM` con la ruta absoluta del ejecutable y `AXE_PATH` con la ruta absoluta de axe.min.js para incluir la auditoría de diálogos. Sin AXE_PATH se omite esa comprobación.

```sh
node qa/avatar-playback.mjs
CAMERA_QA=1 SIGNALINK_CAPTURE=1 node qa/turn-guide.mjs
SIGNALINK_EVIDENCE_DIR="$PWD/evidencia" node qa/citizen-flow.mjs
```

| Prueba | Acción y evidencia | Resultado esperado |
| --- | --- | --- |
| 01 a 06 | Abrir, elegir canal, escribir, cancelar el descarte y corregir | Foco en la consulta. Texto temporal fuera del historial al preparar la respuesta. |
| 07 a 09b | Redactar «Hola», enviar, compartir, pulsar Escape dos veces y simular falta de WebGL 2 | Sin descarga anticipada. La devolución protege la vista interna. Texto y alternativas disponibles. |
| 10 a 11b | Reproducir a 0,5×, pausar, continuar, repetir y devolver | Un GLB por recorrido. El lienzo cambia al reproducir y se conserva en pausa. El visor se desmonta al devolver. |
| 12 a 15 | Ampliar una frase que contiene «Hola», reformular y pedir intérprete | Sin saludo fuera de contexto. Foco en la redacción. Aviso al personal sin despacho automático. |
| 16 y 17 | Confirmar cierre. Abrir otra atención y cambiar de sesión durante una escritura demorada | El texto tardío no aparece en la nueva sesión. |
| Guía y cámara | Revisar límites 500/501, error y reintento, contexto de turno, aclaración, intérprete y cierre. Simular permiso denegado y reintentar con vídeo sintético | El personal corrige antes de guardar. Al salir se detiene la pista. Capturas Turno y camera en apps/web. |

La prueba monta componentes reales con un adaptador de datos en memoria y navegación local. Las vistas son 1440 × 900 y 390 × 844 con emulación táctil. No cubre autenticación, Supabase remoto, instalación de la PWA, cámara física, lectores de pantalla ni calidad lingüística. Contrastar la lectura y el gesto con usuarios de LSB antes de su uso institucional.

El ensayo de movimiento compara 81 poses de la fuente, del ajuste previo de torso y de la copia con IK. Verifica los 43 huesos, los 42 clips y la integridad de la fuente. En HOLA se calcula el objetivo de muñeca sobre la pose de torso, se resuelven las dos longitudes y el plano de flexión, y se restaura la orientación mundial de la palma en cada clave. Los tiempos de las últimas claves se redistribuyen para dar 350 ms a la bajada. Los dedos conservan sus valores por pose. Los otros 41 clips no se alteran.

La expresión usa los canales de DEMO_EYE_BLINK, DEMO_BROW_LIFT y DEMO_CHEEK_SMILE. Se prueban nueve mallas, la neutralidad de la boca, los límites del gesto y la pausa. El cálculo sucede al preparar el clip en el cliente. No requiere subir imágenes ni ejecutar un modelo de inferencia.

Para comprobar el resultado visual desde `apps/web`, con el mismo Chromium y un directorio nuevo, ejecuta `SIGNALINK_EVIDENCE_DIR="$PWD/poses" node qa/avatar-sequence.mjs`. Se guardan cinco retratos y 61 fotogramas del visor real entre 0 y 2 s, incluidos ambos extremos. El muestreo a 30 Hz no es una medición de FPS del dispositivo.

### Prueba autenticada de ventanilla

La ejecución con Supabase es independiente de las pruebas locales. Requiere una PWA de QA iniciada en loopback, un proyecto de QA autorizado y una cuenta de personal desechable y exclusiva, con acceso activo y sin historial. El operador debe poder retirar los registros de esa cuenta al terminar. Usa el gestor de secretos del entorno para `SIGNALINK_QA_EMAIL` y `SIGNALINK_QA_PASSWORD`. Nunca registres contraseñas, cookies o tokens en capturas, trazas ni Git.

- Define `SIGNALINK_QA_BASE_URL` como origen HTTP local de la PWA. Usa la misma URL del proyecto para `SIGNALINK_QA_URL` y `NEXT_PUBLIC_SUPABASE_URL`. La PWA y el guion usan la clave publicable `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Con `CHROMIUM` y un directorio privado de capturas en `SIGNALINK_EVIDENCE_DIR`, ejecuta `node qa/citizen-live.mjs` desde `apps/web`. El código de salida 2 indica que la prueba no comenzó por falta de configuración o destino inválido.
- El guion comprueba la cuenta de prueba y usa el inicio de sesión de la aplicación. Crea una atención con tres respuestas por tamaño de pantalla. Verifica el diálogo de lectura, el saludo, la aclaración, la petición de apoyo, la recarga, el cierre y la salida. El SDK verifica los mensajes de la cuenta después de cada cierre.
- Solo documenta como sesión verificada una ejecución exitosa con recarga y salida. Ante una interrupción, comprueba los registros parciales antes de reintentar. El guion no modifica permisos ni elimina cuentas. El administrador autorizado debe retirar exclusivamente las dos atenciones de prueba y sus seis mensajes, o el subconjunto confirmado si hubo un fallo, y cerrar la cuenta temporal.
