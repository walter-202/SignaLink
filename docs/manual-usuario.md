# SignaLink · Manual de usuario

**La Voz de tus Manos · Edición QA**

SignaLink ayuda a conversar durante un trámite. La persona atendida puede leer, escribir, usar señas o pedir apoyo. El personal revisa las propuestas con ella y deja constancia de lo acordado. El reconocimiento de señas aisladas y el avatar son experimentales. Para una decisión importante, comprueba el significado con la persona y recurre a un intérprete de Lengua de Señas Boliviana (LSB) cuando haga falta.

| Quiero… | Por dónde empiezo |
| --- | --- |
| Elegir cómo conversar en una oficina | [Ventanilla](#ventanilla) |
| Pedir un turno o responder una pregunta | [Guía para la persona atendida](#turno) |
| Instalar la aplicación o entrar con mi cuenta | [Acceso](#acceso) |
| Atender con texto, cámara o dictado | [Atención](#atencion) |
| Consultar una conversación o retomar un caso | [Historial](#historial) |
| Revisar vocabulario y planificar grabaciones | [Laboratorio](#laboratorio) |
| Grabar una seña con permiso | [Estudio](#estudio) |
| Compartir una toma, revisarla o retirar el permiso | [Tareas entre cuentas](#tareas) |
| Comprobar la calidad o formar un conjunto de datos | [Calidad y versiones](#revision) |
| Elegir qué reforzar, entrenar y evaluar | [Entrenamiento](#entrenamiento) |
| Probar una revisión en otro equipo y volver atrás | [Registro y distribución](#distribucion) |

![Recorridos por rol en SignaLink](architecture/figures/Y-recorridos.svg)

<a id="ventanilla"></a>
<a id="institucion"></a>
## Abrir y gestionar una institución

Después de entrar, **Inicio** muestra tu espacio. Si ya existe una institución, comparte tu **Identificador de personal** únicamente con quien administra las cuentas. Pulsa **Comprobar asignación** después de que te vinculen. Si aparece «Instalación pendiente», comunícalo al equipo técnico. Puedes continuar con Atención individual mientras esté disponible.

### Primera configuración

1. **Responsable de instalación**. Cierra cualquier caso abierto. Elige **Registrar institución** una sola vez. Indica el nombre, el sector público o privado, la sucursal principal y tu nombre. Comprueba el resumen antes de crearla. Tu cuenta queda como administradora. Cada cuenta tiene una única institución. El historial personal previo queda separado y deja de mostrarse.
2. En **Administración**, corrige el nombre o sector en Organización. Crea las sucursales y departamentos. Registra cada ventanilla y dispositivo en su sucursal. Los departamentos son un catálogo y el inventario no mide conexiones en vivo.
3. En **Usuarios y roles** busca por nombre, rol o sucursal. Filtra activos o inactivos y pulsa **Limpiar** para volver a toda la lista. En **Vincular usuario**, comprueba la identidad del titular del ID habilitado, escribe el nombre y elige rol y sede. Solo Auditoría puede quedar sin sede. Para retirar acceso, edita y desmarca **Activo**. Cierra los casos pendientes antes de trasladar al funcionario. Reasigna personal y recursos antes de inactivar una sucursal. No compartas contraseñas.
4. Abre **Configuración institucional**. En Identidad guarda color, logotipo HTTPS, contacto y horario. En Privacidad escribe la política y el plazo declarado en días. Encarga al responsable de datos su cumplimiento, pues no hay borrado automático. En Apoyo e intérpretes indica a quién llamar. En Modelos y servicios habilita o deshabilita la cámara y, si corresponde, indica el portal de trámites HTTPS. Usa enlaces institucionales de confianza sin identificadores ni claves. Recarga los puestos después de cambiar la política.
5. En **Trámites y contenidos**, crea el trámite y sus requisitos, frases frecuentes y recursos accesibles. Guarda cada ficha. Busca por nombre para editar o inactivar. Con un catálogo de trámites configurado se muestran los activos y Orientación general. Comprueba el cambio en Atención antes de anunciarlo al equipo. Si otra persona guardó antes, actualiza, compara y repite solo tu cambio.

### Quién puede hacer qué

| Rol | Funciones visibles y alcance |
| --- | --- |
| Funcionario | Inicio, Atención, Historial propio, Solicitudes y derivaciones, Seguimiento propio y consulta de trámites y contenidos. |
| Supervisor | Inicio, solicitudes de su sede, Seguimiento, consulta de contenidos, Supervisión y Reportes de la sucursal. Resuelve avisos dirigidos a ella. |
| Auditor | Consultas de toda la institución, reportes y Auditoría. Sin edición de la organización ni acceso a los mensajes. |
| Administrador | Configuración y administración, auditoría e indicadores institucionales. Puede atender y consultar sus conversaciones propias, además de resolver avisos. |

El acceso a Laboratorio se concede por separado. No habilita el historial de otras personas.

### Resolver una derivación entre sedes

1. El funcionario inicia una atención, elige el trámite y abre sus requisitos. En **Frases frecuentes** selecciona y revisa el texto antes de enviarlo. Si la cámara está deshabilitada, ofrece el teclado o ayuda humana.
2. Mantén la atención abierta y ve a **Solicitudes y derivaciones**. Elige Apoyo, Intérprete o Derivación. En el último caso, selecciona otra sede activa y pulsa **Enviar solicitud**. Verifica que figure en Abiertas. Solo puede haber una abierta del mismo tipo por caso. El aviso no transfiere el expediente ni reserva un intérprete.
3. El supervisor de destino actualiza su bandeja, coordina la ayuda y pulsa **Marcar resuelta → Confirmar resolución**. Comprueba **Resueltas**. El funcionario vuelve a Atención, confirma el próximo paso con la persona y finaliza. Verifica la referencia en Historial.
4. En **Seguimiento** busca la referencia o el trámite. Pulsa **Hoy** para limitar el periodo o **Filtros** para ajustar sede, estado y fechas. Vuelve a pulsar el botón para plegar el panel. Quita un criterio con su × o usa **Limpiar filtros** para quitar todos. **Supervisión** agrupa por funcionario. En **Reportes** revisa los filtros antes de exportar CSV. Protege el archivo descargado. **Auditoría** permite revisar los últimos cambios institucionales.
5. Los resúmenes abarcan hasta 500 casos recientes dentro del alcance permitido, 200 solicitudes y 100 eventos. Actualiza para ver cambios de otros puestos. No uses estos cortes como cierre contable.

[Ver diagrama de operación](architecture/figures/AC-institucion.svg) · [Repetir la prueba](qa/recorrido-roles.md#empresa)


## Conversar en una oficina pública o privada

El personal abre el trámite con su cuenta y permanece junto a ti. No necesitas registrarte. Pídele que abra **Elegir canal** antes de acercarte la pantalla. En esa vista la cámara se apaga y dejan de verse las notas y la conversación previa.

| Si eliges… | Qué ocurre | Qué hace el personal |
| --- | --- | --- |
| **Escribir mi consulta** | Escribe hasta 500 caracteres y pulsa **Mostrar al personal**. Evita contraseñas y datos de documentos. | Lee la consulta contigo, confirma lo que necesitas y pulsa **Borrar y preparar respuesta**. La consulta se borra sin enviarse al historial. |
| **Usar señas** | Devuelve la pantalla. Elegir esta opción deja la cámara apagada. | Pide permiso antes de iniciar la cámara. Si la propuesta es dudosa, la corrige contigo o cambia de canal. |
| **Pedir intérprete** | El sistema muestra tu preferencia. No se ha hecho una reserva. | Consulta el servicio de la institución, explica la disponibilidad y acuerda qué hacer mientras tanto. |

Puedes **Cambiar de opción**. Si ya escribiste, cambiar elimina el texto. Devuelve el equipo antes de que el personal vuelva a la atención. Confirma el próximo paso con tus propias palabras o señas. Si no está claro, pide otra explicación.

<a id="turno"></a>
## 1. Para la persona atendida

Puedes usar la pantalla que te ofrece el personal. No necesitas una cuenta. Si prefieres escribir, pide que dejen la cámara apagada.

1. Pide al personal que abra **Guiar solicitud de turno**. Elige una frase o escribe tu solicitud, por ejemplo «Quiero un turno para renovar mi documento». Puedes escribir hasta 500 caracteres. Evita poner datos de tu documento.
2. Pulsa **Revisar solicitud**. Si algo está mal, elige **Corregir**. Cuando el texto diga lo que quieres pedir, pulsa **Confirmar solicitud** y devuelve la pantalla al personal.
3. Si eliges **Usar señas**, revisa las palabras que propone la cámara antes de guardarlas. Puedes **Volver al teclado**. La referencia v4 todavía requiere escribir palabras como «turno».
4. Lee la respuesta en letra grande. Pulsa **Responder** si quieres contestar, **Explícamelo de otra forma** si algo no quedó claro o **Solicitar intérprete** para pedir ayuda al personal.
5. Pulsa **Sí, entendí** solo cuando tengas claro qué hacer. Si cambias de opinión, elige **Volver a revisar** antes de cerrar.

**Importante.** Esta guía comunica la solicitud. El personal debe gestionar por separado la reserva de un turno o el contacto con un intérprete. Antes de irte, comprueba con el personal si existe una reserva y cuál es el siguiente paso.

<a id="acceso"></a>
## 2. Entrar, instalar y reconocer tus permisos

Abre el enlace HTTPS de tu institución. En la pantalla de acceso (`/login`), escribe **Correo electrónico** y **Contraseña** y pulsa **Iniciar sesión**. Solicita la cuenta o el restablecimiento de acceso al responsable de tu institución. No hay registro público.

- Si aparece **Instalar SignaLink**, pulsa el botón y confirma en el navegador. En iPhone o iPad, abre el sitio en Safari y elige **Compartir → Agregar a pantalla de inicio → Agregar**. También puedes trabajar desde el navegador.
- Si la cuenta está pendiente de autorización, pide que habiliten tu acceso de personal. Usa **Cerrar sesión para usar otra cuenta** si te equivocaste de cuenta.
- En celular, pulsa **Abrir navegación** para cambiar de sección. En **Configuración**, activa **Contraste alto** si lo necesitas. La preferencia dura la sesión.
- La instalación no garantiza trabajo sin conexión. Para consultar registros y confirmar cambios necesitas internet. Si se corta la conexión, conserva la pantalla abierta y verifica lo guardado al reconectar.

| Acceso | Qué puedes hacer |
| --- | --- |
| Personal habilitado sin institución | Gestionar tus atenciones y consultar el historial de tu cuenta. |
| Personal habilitado para Laboratorio | Comparar referencias y preparar un plan de recolección. |
| Miembro del Estudio con acceso al Laboratorio | Consultar el catálogo, grabar, comprobar la calidad de tus tomas, asignarlas a otra cuenta y retirar el consentimiento. |
| Miembro con permiso adicional de revisión | Recibir tareas y decidir sobre tomas ajenas asignadas. También puedes crear versiones, entrenar y comparar modelos de tu propia cuenta. |

Los permisos los asigna la institución. Si falta una sección, indica al responsable qué tarea necesitas realizar. Las grabaciones de otra cuenta no se transfieren automáticamente a tu bandeja. Coordina los permisos antes de organizar una jornada de grabación. Nunca compartas contraseñas.

### Qué información queda guardada

| Acción | Qué ocurre |
| --- | --- |
| Usar la cámara en Atención | El navegador procesa el video localmente. El texto de una propuesta entra en el historial al confirmarlo. |
| Escribir en la guía de turno | La solicitud escrita y la confirmación de comprensión son temporales. La respuesta que envía el personal sí queda registrada. |
| Dictar | El servicio del navegador puede procesar el audio. Usa el teclado si no puedes autorizar ese tratamiento. |
| Guardar observaciones | Quedan asociadas a la atención en la cuenta de personal. Evita mostrarlas al compartir la pantalla. |
| Pulsar **Guardar en QA** en Estudio | Se sube un video sin audio al espacio privado de grabaciones con sus códigos y etiquetas. |
| Pulsar **Asignar tarea** | La cuenta elegida podrá abrir ese video mientras la tarea esté pendiente. Verá intención y región. Los códigos de participante y consentimiento se conservan en la cuenta que grabó. El rostro y el contexto pueden identificar a la persona. |
| Pulsar **Confirmar decisión** | Queda registrada la decisión junto con la glosa o el motivo y la observación, si la escribiste. Quien envió la toma podrá leer ese resultado. Se cierra el acceso del revisor al video. |

<a id="atencion"></a>
## 3. Atender y cerrar un trámite

### Abrir la conversación

1. En **Atención** (`/atender`), comprueba la referencia y el estado. Si ya hay un caso en curso, verifica que corresponda a la persona presente. Para un nuevo caso, usa **Iniciar atención** o **Iniciar nueva atención**.
2. El nuevo caso comienza como **Orientación general**. Con el catálogo predeterminado, en **Trámite** puedes cambiar a Registro ciudadano, Certificado de nacimiento, Renovación de documento, Solicitud de información, Atención de servicios o Consulta sobre un contrato. Comprueba los requisitos y horarios de tu oficina antes de responder.
3. Abre [Elegir canal](#ventanilla) y mantén el equipo bajo tu supervisión. Si está deshabilitado, termina el dictado o captura, revisa propuestas y borradores, guarda las notas y espera a que termine la sincronización. Si necesita un turno, guarda las notas pendientes, resuelve cualquier borrador y abre la [guía de turno](#turno). Para otras consultas, sigue en atención libre.

En la guía, una sugerencia del sistema se puede **Usar como borrador**. Comprueba las condiciones reales del trámite y escribe una indicación breve. Si la persona pide ayuda, gestiona el apoyo por el canal de tu institución. Para abandonar la guía sin cerrar el caso, usa **Salir de la guía → Volver a atención libre**. Se pierden la solicitud escrita y la confirmación local. Se conservan los mensajes guardados y el borrador de respuesta. Salir de la guía no implica comprensión.

### Recibir una propuesta por cámara

1. Pregunta si la persona desea usar la cámara. Pulsa **Usar señas** o **Activar cámara** y acepta el permiso del navegador. Busca buena luz y encuadra el torso y ambas manos.
2. En **Ajustes de captura**, comprueba **Detectar landmarks en el navegador**. Los *landmarks* son puntos de referencia del cuerpo y las manos. Espera a que la detección y el modelo estén listos.
3. En **Nivel y sección**, elige el vocabulario que necesitas. Revisa el modelo recomendado y las palabras que falten. Las secciones se acumulan de la siguiente forma.

| Nivel | Vocabulario requerido |
| --- | --- |
| 1 · Básico | 42 glosas de alfabeto, números, saludos y cortesía. El espacio es un control adicional. |
| 2 · Presentación personal | El básico más nombre, trabajo y residencia. |
| 3 · Profesiones | Los niveles 1 y 2 más seis profesiones. |
| 3 · Ciudades | Los niveles 1 y 2 más La Paz, Sucre y Cochabamba. |
| General | Todas las secciones anteriores. |

4. Pulsa **Iniciar**. Pide una seña a la vez. Al terminar pulsa **Detener** o **Detener y revisar**. Si cambias de ventana durante la captura, repite la última seña.
5. En **Editar propuesta**, corrige el texto con la persona. El límite es de 500 caracteres. Una puntuación alta puede acompañar una interpretación errónea. Si hay dudas, **Descartar** permite repetir. Si el texto es correcto, pulsa **Confirmar mensaje** y comprueba que aparezca en la conversación.
6. Pulsa **Detener cámara** cuando ya no la necesites. Para cambiar de modelo o motor, termina la captura y resuelve la propuesta pendiente.

**Si la cámara falla**, revisa el permiso del sitio y pulsa **Reintentar**. Si falla el modelo, abre **Ajustes de captura → Reintentar carga**. Si el motor experimental presenta problemas, vuelve a **Compatible** cuando esté disponible. Ofrece escritura o asistencia humana si la captura sigue sin funcionar.

### Responder, tomar notas y finalizar

- En **Responder**, escribe hasta 500 caracteres. También puedes elegir **Frases frecuentes** o pulsar **Dictar** y luego **Detener**. Revisa especialmente fechas, horarios y requisitos. Pulsa **Enviar** o usa **Ctrl + Enter**. Verifica que la respuesta aparezca una sola vez.
- En **Catálogo LSB**, busca una expresión exacta, por ejemplo «Hola». Comprueba la ficha y el estado de la animación antes de reproducirla. Si falta el clip o no coincide con lo que quieres decir, muestra el texto. El avatar no traduce frases libres.
- Escribe un máximo de 300 caracteres en **Observaciones internas**. Sal del campo y espera a ver **Guardado**. Ante un conflicto, conserva el texto necesario de forma segura antes de usar **Descartar cambio local**. Comprueba la versión guardada y vuelve a aplicar la corrección.
- Detén el dictado y la captura, confirma o descarta propuestas y envía o borra borradores. Pulsa **Finalizar atención**, verifica el resumen y elige **Sí, finalizar**. Si algo falta, elige **Seguir atendiendo**. Espera la confirmación del cierre antes de iniciar otro caso.

<a id="historial"></a>
## 4. Buscar y retomar una atención

En **Historial** (`/historial`), escribe una referencia, el tipo de trámite o palabras de la conversación. Se usan los primeros 500 caracteres de la búsqueda. Si pegas más, verás un aviso. Combina **Estado** y **Fecha**. Si no encuentras un caso antiguo, selecciona **Todas las fechas**. **Limpiar filtros** restablece los últimos 30 días.

Pulsa **Ver detalle** en la fila y comprueba la referencia y abre **Ver conversación**. La conversación muestra el mismo origen en Atención e Historial. En los mensajes del personal podrás distinguir texto, frase frecuente y dictado del navegador. La etiqueta indica cómo se compuso la respuesta y no garantiza que su contenido sea correcto. Una atención en curso permite **Continuar atención**. Para una finalizada, elige **Reabrir atención**, revisa la referencia y confirma. Una cancelada queda para consulta. Si tienes trabajo pendiente en otra atención, vuelve a ella y resuélvelo primero.

Si el contenido cambió mientras navegabas, revisa la primera página y pulsa **Actualizar historial**. Ante un error usa **Reintentar carga**. Antes de dejar un equipo compartido, comprueba que los cambios estén guardados y pulsa **Cerrar sesión**. Si aparece el aviso de trabajo pendiente, cancela la salida y revisa la toma, las notas o el borrador. Al salir se pierden los cambios sin guardar.

<a id="laboratorio"></a>
## 5. Planificar el vocabulario

El Laboratorio separa **Estudio lingüístico** (tomas, revisión y planificación), **Inteligencia artificial** (comparación, datasets y entrenamiento) y **Administración**. Solo verás las tareas de tu perfil. En **Administración → Accesos y recursos** puedes consultar tus capacidades. Si eres revisor, pulsa **Probar servidor**. El tiempo de inferencia cubre el cálculo del modelo. El total incluye también la solicitud y la verificación de acceso. Si está ocupado, espera y vuelve a intentar. Si figura sin configurar, pide al responsable técnico que revise el servicio. La prueba funciona con datos artificiales y no cambia el modelo de Atención.

**Ensayos con datos sintéticos.** Un permiso para compartir una toma con otra cuenta no concede permiso para entrenar. Comprueba ambos por separado. En modo sintético puedes probar el circuito del Laboratorio. Las métricas de ese ensayo no acreditan precisión lingüística. Si falta el vocabulario básico, el piloto de turnos queda bloqueado aunque el experimento parcial sí pueda ponerse en cola. Tras retirar el consentimiento, comprueba en **Datasets** que la versión afectada figure como retirada. Gestiona aparte las copias exportadas.

En **Laboratorio** (`/laboratorio`), distingue la *intención* que alguien quiere comunicar de la *glosa*, la etiqueta que una persona revisora asigna a una seña. Una intención puede necesitar varias señas o admitir variantes.

- **Comparar** muestra fichas de recursos para Bolivia y otras lenguas de señas. Filtra por lengua y abre la ficha. Cuando haya vocabulario disponible, busca una etiqueta. Seleccionar una referencia extranjera solo cambia la ficha.
- En **Plan LSB**, marca intenciones nuevas, indica de 1 a 500 participantes y de 1 a 100 repeticiones por intención y persona. Por ejemplo, dos intenciones con cinco personas y tres repeticiones dan 30 clips previstos. Pulsa **Guardar lote en el plan**, revisa **Lotes** y usa **Exportar JSON** antes de cerrar. **Importar** sustituye el plan local tras confirmar.
- En **Catálogo**, busca un término y revisa qué puede reconocer la cámara y qué puede mostrar el avatar. Selecciona una versión para consultar la evidencia. Un guion indica datos insuficientes. En **Editar ficha de planificación** revisa prioridad, movimiento, manos, componente facial y región. **Exportar plan** guarda las fichas editadas por separado del plan de lotes. Para preparar una toma, elige la situación que corresponda.

Si ves **Probar avatar 3D** en el acceso, puedes abrir el visor técnico (`/avatar-lab`) sin iniciar sesión. Revisa la vista, el clip y el fotograma. Para inspeccionar un archivo local, usa un modelo GLB de hasta 25 MB. Esta demostración no da acceso a las conversaciones.

<a id="estudio"></a>
## 6. Grabar con consentimiento

Antes de abrir **Estudio**, verifica que exista un permiso registrado para grabar y revisar el video. El permiso para entrenar se comprueba por separado. Usa códigos estables y guarda la correspondencia con la identidad fuera de SignaLink, según el procedimiento de tu institución.

| Campo | Cómo completarlo |
| --- | --- |
| Intención | Elige la situación en español. Si vienes de una solicitud de refuerzo, comprueba la intención ya asignada. |
| Participante | Usa `P-` y de 3 a 8 dígitos, por ejemplo `P-001`. Conserva el código de la misma persona en todos los lotes. |
| Consentimiento | Usa `C-` y de 3 a 8 dígitos, por ejemplo `C-001`. Debe corresponder al permiso de esa persona. |
| Región | Elige el departamento o **Sin especificar** si no lo conoces. |
| Lote | Escribe un número entero entre 1 y 999. |
| Autorización registrada | Marca la casilla tras comprobar el permiso. Si cambias un código, vuelve a verificarlo. |

1. Pulsa **Activar cámara**. Asegúrate de que se vean cara, torso y ambas manos. Pulsa **Grabar** y luego **Detener**. Procura una toma de 1 a 15 segundos y hasta 8 MB.
2. Revisa la vista previa. Si faltan manos o la intención es incorrecta, usa **Descartar** y repite. Antes de guardar, la toma solo está en memoria.
3. Pulsa **Guardar en QA**. Espera el mensaje de confirmación y comprueba **Mis tomas**. Si se pierde la conexión, no cierres la pantalla. Al recuperarla, actualiza la lista y comprueba si ya se guardó antes de repetir.
4. Para corregir intención o región, usa **Editar etiqueta → Guardar cambios**. Los códigos y el lote quedan bloqueados en la edición. Si hay un error de identidad o permiso, detén el uso de esa toma y consulta al responsable.

**Antes de corregir o eliminar**, identifica las versiones afectadas. El cambio puede retirar conjuntos y modelos derivados. **Eliminar toma → Sí, eliminar** requiere confirmación. Si se retira una versión, deja de usar las copias exportadas y elimínalas según el protocolo institucional.

<a id="revision"></a>
## 7. De la grabación a la revisión independiente

**Quien graba** comprueba la calidad técnica y verifica los permisos. **Otra persona**, con su propia cuenta de revisión, evalúa el significado. Nadie puede aprobar una toma propia. Los números de captura corresponden al recorrido visual de [pruebas por rol](qa/recorrido-roles.md#capturas).

![Asignación, revisión independiente y retiro del consentimiento](architecture/figures/Z-colaboracion.svg)

### Comprobar la calidad · capturas 01–03

1. En **Laboratorio**, abre **Calidad**. Si tu cuenta tiene permiso de revisión, esa pestaña se llama **Revisión**. Selecciona una toma tuya. **Priorizar esta página**, si está disponible, ordena las tomas según resultados previos de validación.
2. Pulsa **Analizar con MediaPipe**. Se requieren al menos cinco fotogramas, una mano completa en al menos el 70 % y nariz y hombros visibles en al menos el 70 %. Si ves **Repetir captura**, vuelve al Estudio y corrige el encuadre.
3. Con **Calidad suficiente**, pulsa **Ir a Tareas**. Si la lista está vacía, usa **Comprobar calidad** y revisa **Enviadas** por si ya existe una tarea.

<a id="tareas"></a>
### Compartir con una persona revisora · capturas 04–09

1. **Quien revisa** entra en **Laboratorio → Tareas → Recibidas → Mostrar código**. Pulsa **Copiar**, envía el código por un canal privado acordado y pulsa **Ocultar código**. Si el portapapeles falla, selecciónalo y cópialo manualmente. El código se reutiliza. Evita incluirlo en informes o capturas.
2. **Quien grabó** verifica la identidad de la otra persona por ese canal. En **Tareas → Asignar toma**, selecciona **Toma para revisión**. Comprueba la intención, el participante, la región y el permiso registrado. Pega el **Código del revisor** completo, de 36 caracteres con guiones. Las dos cuentas deben estar habilitadas en el mismo entorno de datos, real o simulado.
3. Confirma que existe permiso para **compartir este video con el revisor elegido**. Sin ese permiso, detente. Marca la segunda casilla solo si el registro también permite **entrenar**. Si cambias la toma o el código, comprueba de nuevo ambas casillas. En **Simulación de QA** todos los permisos y ejemplos son ficticios.
4. Comprueba si elegiste solo revisión o también entrenamiento. Pulsa **Asignar tarea** una vez. En **Enviadas**, verifica la tarea **Pendiente** y el alcance del permiso. Si falla el envío, pulsa **Actualizar** y comprueba si ya existe antes de repetirlo.

### Revisar y decidir · capturas 10–17

1. En **Tareas → Recibidas**, pulsa **Actualizar** y después **Abrir toma**. Reproduce el video hasta el final. Comprueba el significado, las manos, la orientación, el movimiento y la expresión facial. Si la verificación del video falla, actualiza la bandeja. Nunca pidas una copia por otro medio.
2. Marca **He revisado la toma** solo si puedes decidir de manera independiente. En **Observación opcional** escribe hasta 240 caracteres sin datos personales. Por ejemplo, «Repetir con ambas manos dentro del encuadre». Elige una acción.

| Acción | Cuándo y cómo usarla |
| --- | --- |
| **Aprobar glosa** | La seña corresponde a la intención. Escribe la **Glosa LSB** de 1 a 64 caracteres. Puedes aprobarla aunque el permiso sea solo para revisión. |
| **Solicitar otra toma** | Una nueva captura puede resolver la duda. Selecciona un motivo e indica qué corregir. |
| **Rechazar** | La toma debe quedar fuera. Elige un motivo. Si hay dudas sobre el consentimiento, avisa al responsable para que compruebe el permiso. |

3. Para devolver o rechazar, los motivos son **Visibilidad de manos**, **Encuadre**, **Significado incorrecto**, **Variante por confirmar**, **Sin autorización** y **Otro motivo**. Revisa el resumen. Usa **Volver a editar** para corregirlo o **Confirmar decisión** para guardarlo. Avisa a quien grabó para que consulte **Enviadas → Actualizar**.

**Al cambiar de ventana**, actualizar o cerrar la toma se cierra el reproductor. Si sales antes de confirmar, tendrás que abrirla y revisarla de nuevo. Si otra persona retiró el permiso mientras revisabas, la decisión ya no se acepta.

### Consultar el resultado y retirar el permiso · capturas 14–19

| Estado en Enviadas | Siguiente paso de quien grabó |
| --- | --- |
| Pendiente | Coordina la revisión y pulsa **Actualizar** para consultar cambios. |
| Aprobada | Verifica la glosa y el alcance del permiso. Una aprobación con **Solo revisión** queda fuera del conjunto de entrenamiento. |
| Repetición solicitada o Rechazada | Lee el motivo y la observación. Si corresponde volver a intentarlo, comprueba el permiso, graba otra toma y analiza su calidad. |
| Sin vigencia | La toma o el análisis cambiaron. Comprueba la versión actual y repite el control técnico antes de asignar. |
| Consentimiento retirado | Comprueba que se hayan retirado los conjuntos afectados. Si retiraste antes de una decisión, solo vuelve a asignar con un nuevo permiso válido. |

Para retirar el permiso, localiza la tarea en **Enviadas → Retirar consentimiento**. Comprueba que es la correcta y pulsa **Confirmar retiro**. Puedes hacerlo aun después de una aprobación. Se bloquean las nuevas lecturas y decisiones del revisor. Se retiran las versiones afectadas y los trabajos derivados. El retiro no borra la grabación original ni recupera un video ya cargado o una exportación previa. Pide al responsable que gestione esas copias según el protocolo institucional.

### Crear una versión

La toma pertenece a quien la grabó. La aprobación no transfiere esa biblioteca al revisor. Si tu cuenta de captura carece de **Datasets**, consulta al responsable sobre la habilitación de tu cuenta. Incluso con ese permiso, otra persona debe aprobar tus tomas.

1. En **Datasets**, comprueba cuántas tomas propias tienen calidad suficiente, aprobación independiente y autorización para entrenar. Usa **Crear versión** si la selección cambió. Se admiten hasta 10 000 tomas. Comprueba la nueva versión antes de **Descargar JSON**. El archivo contiene etiquetas y datos de movimiento. Trátalo como información protegida.
2. Comprueba la separación por persona. La meta es 80 % para aprender, 10 % para ajustar y 10 % para la prueba final. Con pocas personas pueden faltar grupos. Mantén a cada participante en su grupo original.

<a id="entrenamiento"></a>
## 8. Entrenar, comprobar y decidir

En **Entrenamiento**, elige un **Dataset** vigente. El número de versión (`v`) identifica los datos. El número de revisión (`r`) identifica un entrenamiento. Una simulación con datos sintéticos sirve para comprobar los pasos del sistema. Sus resultados no estiman la precisión con personas reales.

### Preparar la siguiente ronda

| Pestaña | Acción y comprobación |
| --- | --- |
| Cobertura | Busca la seña, filtra por departamento y elige una meta de 5, 10, 20 o 50 tomas. Revisa tanto personas como tomas. |
| Participantes | Comprueba que cada código aparezca en un único grupo. Si ves **Revisar cruce**, corrige la asignación antes de entrenar. |
| Variantes | Abre una seña con departamento conocido. Guarda una etiqueta revisada de hasta 32 caracteres. Para retirarla, borra el contenido y guarda. El departamento por sí solo no demuestra una variante. |
| Modelos | Usa **Comparar modelos** para contrastar clasificadores de referencia en el navegador. La exactitud cuenta aciertos. El F1 macro da el mismo peso a cada seña. |
| Aprendizaje | Elige una versión anterior o **Sin base**, fija la meta por seña y pulsa **Calcular prioridades**. Revisa primero los aciertos básicos perdidos. |

Para pedir refuerzo, selecciona **Seña por reforzar** y **Situación para grabar**. Pulsa **Preparar en el estudio** cuando haya una situación vinculada y datos reales autorizados. Busca participantes nuevos. Conserva las personas reservadas para validación o prueba en sus grupos.

### Entrenar una red neuronal

1. Abre **Red neuronal**. Necesitas al menos dos señas y personas distintas en entrenamiento, validación y prueba para cada seña.
2. En **Objetivo de entrenamiento**, elige **Experimento del laboratorio** para probar una parte del vocabulario o **Turno con vocabulario básico** para revisar además las 42 glosas básicas y los objetivos TURNO, AYUDA, SÍ y NO. Completa los faltantes indicados.
3. En **Pesos iniciales**, selecciona **Desde cero** o una revisión compatible de una versión anterior. Para continuar un modelo, conserva sus señas y la separación de participantes.
4. Si reutilizas pesos, elige **Todas** o **Memoria representativa** en **Tomas anteriores**. La segunda opción permite un presupuesto de 1 a 64 tomas por seña. Con evidencia compatible, el sistema reparte el presupuesto según la dificultad. Se incluyen las tomas nuevas.
5. Define entre 1 y 30 **Épocas**. Cada época es una pasada por los ejemplos elegidos. Si estás viendo el historial antiguo, pulsa **Volver a los últimos trabajos**. Pulsa **Poner en cola** una vez. El cálculo ocurre fuera del navegador. Usa **Actualizar trabajos** para consultar el estado o **Cancelar trabajo** si corresponde.
6. En **Historial**, abre la revisión. Examina pérdidas, aciertos por seña, tiempo y recursos. Si el trabajo queda en cola, consulta al equipo técnico antes de enviar otro. Si terminó correctamente, conserva juntos **Descargar ONNX** y **Etiquetas y métricas JSON**. La huella SHA-256 identifica los pesos verificados.

Cuando **Historial** muestre «Completado», comprueba la arquitectura. «Red auxiliar de QA» identifica un ensayo técnico de dos colores. No lo uses para interpretar señas. Abre **Ver SHA-256** y compara la huella con el campo sha256 del JSON. Si la descarga queda bloqueada, actualiza el historial y verifica la vigencia del consentimiento. No reutilices una copia de una versión retirada.

### Comprobar el resultado

- En **Banco LSB**, pulsa **Fijar banco** y **Guardar manifiesto**. Para repetir la evaluación, selecciona el mismo conjunto y usa **Abrir manifiesto**. Elige **Base** y **Candidata** con pesos distintos. Pulsa **Comparar modelos**, revisa los resultados por nivel, departamento, participante y seña, y usa **Descargar comparación**. Si sube el total pero se pierde un acierto en HOLA, revisa esa pérdida antes de avanzar.
- En **Rendimiento**, sigue **Cómo preparar el ensayo** con el equipo técnico. Selecciona juntos el manifiesto JSON del ensayo y cinco archivos ONNX. Pulsa **Evaluar en este equipo** y **Descargar informe**. El manifiesto del banco tiene otra finalidad. Compara tiempos en equipos equivalentes y revisa las pérdidas por seña.
- En **Diálogos**, elige la pregunta anterior y escribe un mensaje ficticio de hasta 120 caracteres. Comprueba si mantiene el tema o pide aclaración. En **Revisión de aclaraciones**, selecciona la intención y aprueba o excluye el caso sintético. Puedes **Reabrir caso** y **Descargar aprobados**. Estas decisiones duran en la pestaña y no entrenan automáticamente el modelo.

Si una versión se retira o la comprobación de los archivos falla, usa **Actualizar panel**, confirma que sigues en la cuenta correcta y repite con una versión vigente. Para pedir soporte, indica pantalla, acción, versión, revisión y mensaje de error. Omite nombres, contraseñas, grabaciones y conversaciones.

<a id="distribucion"></a>
## 9. Probar un modelo en tus dispositivos

Necesitas permiso de revisión y conexión. Abre **Laboratorio → Entrenamiento → Banco LSB**. En este panel, promover significa elegir con qué versión se compararán los próximos modelos de esa cuenta y ese banco. La aplicación de Atención sigue usando su referencia habitual.

### Promover con evidencia

1. **Fija el banco y compara** dos revisiones. Si ya hay una referencia central, úsala como Base. Comprueba que te encuentras en la cohorte correcta. Las pruebas rotuladas como Simulación emplean datos ficticios.
2. **Lee los motivos de bloqueo**. La candidata tiene que ampliar el vocabulario sin perder un solo acierto previo. Si al sumar seis aciertos nuevos falla un HOLA que funcionaba, corrige el problema antes de repetir. Revisa también **Ver criterios y límites de medición**.
3. **Promover en QA → Confirmar promoción** inicia la prueba al 10 %. El servidor guarda el cambio para esa cuenta. Si alguien se adelantó, pulsa **Actualizar banco** y comprueba el historial antes de volver a intentar. Puedes descargar el historial local de la versión anterior si sigue en ese navegador.

### Comprobar un segundo equipo

1. Entra con tu misma cuenta, selecciona el mismo dataset y pulsa **Fijar banco**. Verifica el número de revisión y la huella. La promoción no da acceso a las tomas de otra cuenta.
2. Elige **Nivel de prueba**. Básico exige 42 señas. Presentación incorpora otras seis. Profesiones y Ciudades son dos ramas que parten de Presentación. Si faltan señas, abre **Ver señas faltantes** y comprueba qué nivel completo está disponible.
3. Lee el perfil asignado y pulsa **Probar en este dispositivo**. Si aparece Básico al pedir Profesiones, la prueba solo acredita la cobertura indicada. El tiempo p95 es el límite dentro del cual terminaron al menos 95 de cada 100 inferencias. La memoria indicada cubre el evaluador y el modelo, no todo el teléfono.
4. Si el navegador queda fuera de la etapa, espera la siguiente ampliación. Si falta capacidad, prueba una revisión más ligera. Bajar el nivel de vocabulario no hace más pequeño el archivo.

### Ampliar, detener y volver

| Necesidad | Acción y resultado |
|---|---|
| Ensayar con más equipos | Revisa primero los resultados. Pulsa **Ampliar al 50 %** y **Confirmar etapa**. Repite para el 100 %. La proporción es aproximada, especialmente si usas pocos navegadores. |
| Interrumpir pruebas nuevas | **Pausar distribución → Confirmar etapa** conserva la referencia. **Reanudar al 10 %** permite empezar de nuevo. |
| Recuperar la versión previa | Usa **Volver a** y **Confirmar reversión**. La distribución queda pausada. Si se retiró el destino, el panel conserva la referencia actual. |
| Comprobar qué ocurrió | Abre **Historial central → Descargar historial**. Ante un corte de red, vuelve a abrir el banco antes de repetir un cambio. Si el registro no está disponible puedes comparar, pero debes esperar para promover. |

![Del registro central a la prueba de un equipo](architecture/figures/X-distribucion.svg)

## Ajustar la cámara y revisar un entrenamiento

**Personal de ventanilla.** En Atención, acuerda el canal y pide permiso antes de activar la cámara. En **Ajustes de captura**, verifica el nivel, las etiquetas pendientes y **Detectar manos y postura**. En **Opciones avanzadas y licencia** aparecen el motor y el origen del modelo. Si se deniega el permiso, puedes escribir o habilitarlo en el navegador y pulsar **Reintentar**. Para terminar el vídeo, usa **Detener cámara**. Parar el reconocimiento por sí solo conserva la vista previa.

**Personal autorizado del laboratorio.** En **Panel de entrenamiento → Red neuronal**, comprueba la versión del dataset, el objetivo y las señas incompletas. Elige los pesos iniciales y las épocas. Con una base compatible también puedes elegir memoria y cupo por seña. Lee el resumen antes de pulsar **Poner en cola**. Usa **Actualizar trabajos** y elige la revisión en **Historial**. Si el archivo no supera la verificación, actualiza y avisa al responsable antes de usarlo. Descargar una revisión no cambia el modelo de Atención.

## Consultar y ordenar registros de la oficina

En **Seguimiento** y **Reportes**, escribe parte de la referencia o del trámite. **Hoy** filtra por el día de Bolivia. En **Filtros** combina sucursal, estado y fechas. Si el inicio es posterior al fin, corrige una de las fechas antes de exportar. La cruz del buscador borra solo el texto. **Limpiar filtros** también restablece los demás criterios.

En computadora pulsa el encabezado de una columna para ordenar y vuelve a pulsarlo para invertir el orden. En una ventana estrecha, usa **Ordenar por** y **Ascendente** o **Descendente**. Las flechas inferiores recorren grupos de diez. Al cambiar de página vuelves al inicio de la tabla. **Exportar CSV** incluye las atenciones filtradas disponibles, incluso las que no caben en la página actual, sin conversaciones ni notas.

En **Auditoría**, busca una acción o un responsable entre los últimos 100 eventos autorizados. Por ejemplo, escribir «supervision» también encuentra «Supervisión». Si no hay coincidencias, borra el texto para recuperar la lista. Una cuenta sin acceso a la sucursal no adquiere permisos por buscar su nombre.

En **Trámites y contenidos**, revisa el contador de los requisitos o la frase antes de guardar. El aviso **Cambios sin guardar** indica que todavía debes confirmar el borrador.


## Ventanilla compartida · Cómo entregar y recuperar la pantalla

[Ver el flujo de ventanilla](architecture/figures/AG-ventanilla.svg)

1. En **Atención**, pulsa **Iniciar atención** y confirma el trámite. Elige **Elegir canal** antes de girar la pantalla. La persona puede escribir, pedir intérprete o usar señas si la institución habilitó la cámara. Pide permiso antes de encenderla.
2. En **Escribir mi consulta**, la persona dispone de 500 caracteres. **Mostrar al personal** permite revisar y corregir. Si pulsa Escape con texto, puede seguir escribiendo o confirmar el borrado. Evita incluir claves o números de documento.
3. Verifica verbalmente o por escrito lo que entendiste. **Borrar y preparar respuesta** elimina la consulta temporal y coloca el cursor en el campo de respuesta. La consulta temporal queda fuera del historial.
4. Redacta un paso concreto y pulsa **Enviar respuesta**. La respuesta sí se guarda. En la atención libre, **Mostrar al ciudadano** aparece cuando el último mensaje del personal se confirmó en esa sesión. Si queda una propuesta de cámara o un borrador pendiente, resuélvelo primero. En la guía de turno también puedes compartir la respuesta desde la lectura.
5. Comprueba que se ve **Respuesta del personal** antes de entregar el dispositivo. En esa vista se detiene la cámara y se muestra solo el último texto. **Ampliar texto** facilita su lectura. Para «Hola», con el avatar V5 habilitado, se puede pedir **Ver saludo animado**. Con movimiento reducido, pulsa **Reproducir**. **Más lento** reproduce a media velocidad. El saludo es una demostración pendiente de revisión lingüística en LSB. El texto sigue disponible si falla el visor.
6. La persona elige **Sí, entendí**, **Explícamelo de otra forma** o **Pedir intérprete**. La elección orienta al personal durante la sesión. Escape también permite devolver la pantalla sin elegir. Recupera físicamente el dispositivo y pulsa **Personal · Volver a la atención**. Esta pantalla intermedia requiere acompañamiento y carece de bloqueo por credencial.
7. Si hace falta, reformula el mensaje o consulta el canal de intérpretes de tu institución. La aplicación no contacta automáticamente al intérprete. Confirma la comprensión antes de finalizar. En la guía, este paso es obligatorio. Pulsa **Finalizar atención** y revisa el cierre antes de confirmar.

**Ejemplo de reformulación**. En lugar de «Apersónese en la dependencia correspondiente», escribe «Lleve su documento de identidad a la ventanilla 3» si esa es la indicación correcta para el trámite.


### Saludo de demostración en la ventanilla

Con el avatar V5, al compartir «Hola» y pulsar **Ver saludo animado**, la muñeca traza un arco, el codo acompaña la mano y el rostro parpadea y mueve cejas y mejillas. El gesto dura dos segundos a velocidad normal y cuatro con **Más lento**. Si el navegador solicita reducir el movimiento, el saludo espera en pausa. La persona puede leer el texto y volver al personal sin reproducirlo.

Este ajuste se limita al saludo. Las expresiones faciales pueden cambiar el sentido de una seña. Antes de usarlo para comunicar instrucciones en LSB hace falta revisión de personas usuarias de la lengua. Para cualquier duda en un trámite, ofrece otra explicación o coordina la asistencia disponible.

[Diagrama del movimiento y la reproducción](architecture/figures/AH-saludo.svg)
