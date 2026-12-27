# Cómo reproducir la revisión de SignaLink

[Volver a los seis diagramas](README.md) · [Aplicación](../../apps/web/README.md)

## Preparar el entorno

Usar un clon completo, Node 24, pnpm 11.25.0 y Python 3.10 o posterior para los diagramas. Desde la raíz ejecutar `pnpm install --frozen-lockfile`. La PWA vive en `apps/web`. Mantener secretos y artefactos personales fuera del repositorio. Los valores `NEXT_PUBLIC_*` quedan visibles en el navegador al compilar.

| Configuración | Alcance |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Configurar el proyecto QA en `apps/web/.env.local`. Usar una clave publicable. |
| `SIGNALINK_LAB_ADMIN_IDS` | Solo servidor. UUID de usuarios autorizados separados por comas. Una lista vacía cierra el laboratorio. Comprobar también `staff_access.is_active`, membresía `studio_members` y permiso de revisión `can_review`. |
| `NEXT_PUBLIC_SIGNALINK_HISTORY_RPC=1` | Activar tras comprobar la función paginada en la base del entorno. |
| `NEXT_PUBLIC_MEDIAPIPE_WORKER=on` | Ruta opcional para descargar trabajo del hilo principal. Para probar CPU usar `SIGNALINK_MEDIAPIPE_WORKER_CPU=1` durante la copia de recursos. Verificar el modo efectivo. |
| `NEXT_PUBLIC_SIGNALINK_MOTION_QA` y `NEXT_PUBLIC_PROFILE_REVIEW` | Dejar sin configurar en este clon. Las variantes de movimiento y perfil requieren recursos opcionales externos a la rama. El GLB base es V5.32. |

### Modelos locales

El [ONNX v4](../../apps/web/public/models/lsb-reference-v4/model-card.json) está versionado. Para Holistic obtener el [archivo oficial v1](https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task) y conservarlo fuera del repositorio. Desde `apps/web`, sustituir la ruta y ejecutar lo siguiente.

```sh
pnpm prepare:holistic /ruta/holistic_landmarker.task 1 e2dab61191e2dcd0a15f943d8e3ed1dce13c82dfa597b9dd39f562975a50c3f8 13683609
```

Copiar las cuatro variables públicas impresas a `.env.local` para fijar URL, versión, SHA-256 y bytes antes de arrancar o compilar. Los scripts de desarrollo y compilación copian los WASM. Iniciar con `pnpm dev:web` desde la raíz y abrir [localhost](http://localhost:3000). La cámara requiere un contexto seguro, por ejemplo localhost o HTTPS.

### Cambios de Supabase

Revisar primero el historial de [migraciones](../../supabase/migrations). En una instancia de pruebas vacía, aplicar en orden también las migraciones iniciales de octubre. Las cinco siguientes ya constaban en el historial del proyecto QA revisado. Evitar ejecutarlas de nuevo o aplicar directamente este esquema a producción.

1. [20261224233710_signalink_attention_sessions_and_notes.sql](../../supabase/migrations/20261224233710_signalink_attention_sessions_and_notes.sql)
2. [20261224233719_signalink_history_pagination.sql](../../supabase/migrations/20261224233719_signalink_history_pagination.sql)
3. [20261226012711_signalink_qa_private_studio_takes.sql](../../supabase/migrations/20261226012711_signalink_qa_private_studio_takes.sql)
4. [20261226014630_signalink_studio_quality_versions.sql](../../supabase/migrations/20261226014630_signalink_studio_quality_versions.sql)
5. [20261226031024_signalink_training_dashboard.sql](../../supabase/migrations/20261226031024_signalink_training_dashboard.sql)

La rama incremental añade [una migración v2](../../supabase/migrations/20261226042219_signalink_incremental_foundations.sql) y [pruebas separadas](incremental.md). La migración ya figura en el historial de QA. Aplicar una sola vez antes de desplegar clientes v2 en entornos nuevos. La PWA anterior puede leer v1. Evitar combinar clientes antiguos con nuevas descargas v2.

La migración de la [cola de entrenamiento neuronal](entrenador.md) ya se aplicó a Supabase QA. Para el [ajuste incremental](entrenador.md#ajuste-incremental) aplicar después, en orden, [pesos](../../supabase/migrations/20261226053411_signalink_training_incremental_weights.sql) y [validación](../../supabase/migrations/20261226053733_signalink_training_incremental_guard.sql). Ambas están en QA. Actualizar el proceso Python antes de habilitar el nuevo panel. Los procesos anteriores desconocen el origen de los pesos y sus informes incrementales se rechazan. La guía describe el proceso Python y cómo reproducir las pruebas con datos sintéticos.

## Verificar la rama

Desde la raíz, ejecutar las comprobaciones independientes de la sesión y luego las pruebas de la aplicación con su entorno preparado.

```sh
pnpm docs:check
node apps/web/qa/models-check.mjs
node apps/web/qa/quality-check.mjs
pnpm test:model-lab
pnpm lint:web
pnpm test:web
pnpm build:web
```

La prueba interactiva del panel usa Chromium.

1. Preparar una cuenta desechable de QA con acceso al laboratorio y al estudio, `synthetic_qa` y `can_review` activos, sin versiones. Verificar el proyecto antes de escribir. Usar una copia local de [seed.sql](../../apps/web/qa/seed.sql) con el UUID en lugar de `QA_USER_ID` en el editor SQL de QA. Solo sirve para muestras sintéticas.
2. Tras compilar con ese entorno, ejecutar `pnpm --filter @la-voz/web exec next start --hostname 127.0.0.1 --port 4193`. En otra terminal entrar en `apps/web/qa`. El ejecutor necesita resolver el módulo `playwright`. Si pnpm lo mantiene aislado, exponer en `NODE_PATH` el directorio de módulos de la instalación de pruebas con la versión correspondiente. Definir `CHROMIUM` con la ruta al ejecutable.
3. Inyectar en esa terminal `SIGNALINK_QA_EMAIL`, `SIGNALINK_QA_PASSWORD` y las dos variables `SIGNALINK_QA_URL` y `NEXT_PUBLIC_SUPABASE_URL` con la misma URL de QA. El ejecutor no carga automáticamente `.env.local`. Mantener los valores fuera de scripts y registros.
4. Ejecutar en orden `node panel-test.cjs panel-pc`, `node panel-test.cjs panel-mobile` y `node panel-test.cjs panel-edit`. Revisar filtros, cobertura, comparación, persistencia y ausencia de desbordamiento. Mantener `evidence/` privado. Escritorio usa 1440 × 980 y la emulación táctil 390 × 844. Queda pendiente comprobar teléfonos físicos.
5. Cerrar sesión y retirar solo los objetos y registros de la cuenta temporal. Eliminar la cuenta de pruebas desde Auth y comprobar que el UUID ya no tiene registros ni archivos. El ejecutor no administra el ciclo de vida de la cuenta.

Probar la cámara por separado con material autorizado. Para concurrencia abrir dos pestañas de una misma atención, guardar una nota en la primera e intentar guardar una revisión anterior desde la segunda. Verificar que se informa el conflicto y se conserva la primera escritura. Repetir al finalizar y reabrir la sesión. En una segunda cuenta comprobar aislamiento. Conservar únicamente resultados sin datos identificables.

## Mantener los diagramas al día

1. Preparar los cambios con `git add` y ejecutar `pnpm docs:check`. El control local agrupa archivos del índice de Git en seis áreas y compara sus huellas con [la revisión registrada](review.json). Usa el contenido preparado para el commit. Un cambio sin preparar no activa el aviso.
2. Revisar los bloques señalados y los colindantes. Explicar el comportamiento actual, dónde se ejecuta, qué persiste, manejo de errores, evidencia y coste. Separar ideas y datos medidos. Para cambiar un diagrama editar [render.py](render.py) y ejecutar `python3 docs/architecture/render.py`. Los SVG se generan con la biblioteca estándar. Revisarlos en pantalla pequeña y grande.
3. Preparar también la guía y las figuras. Solo después de revisar todos los cambios ejecutar `python3 docs/architecture/check.py --review`, preparar `docs/architecture/review.json` y repetir `pnpm docs:check`. Indicar en la revisión por qué cambió cada flujo o qué se comprobó si conserva su forma.
4. El control revisa correspondencia de SVG, enlaces internos de estas guías y huellas de módulos incluidos en [check.py](check.py). Depende de que se ejecute. No deduce si el texto es semánticamente correcto ni detecta cambios externos en Supabase o en la configuración de despliegue. Para áreas nuevas actualizar también la función `group`.

**Propuesta de optimización** · Anotar número de figura y bloque, síntoma, dispositivo, carga, valor inicial, cambio aislado, resultado esperado y regla de reversión. Para cámara comparar latencia p50/p95, cuadros omitidos, memoria y discrepancias sobre las mismas secuencias. Para base de datos medir llamadas, bytes y conflictos por operación. Evitar publicar sesiones o vídeos en el informe.

## Instalar el módulo institucional en un entorno de prueba autorizado

Después de las migraciones previas, revisar [20261228120000_signalink_enterprise.sql](../../supabase/migrations/20261228120000_signalink_enterprise.sql) en una copia aislada. Añade las claves institucionales a las atenciones sin asignar registros históricos. Antes de habilitar la interfaz, probar con personal habilitado y sin atención activa. El registro inicial está abierto a cuentas staff habilitadas sin afiliación. En un despliegue dedicado, limitar la provisión de esas cuentas al responsable y acordar el alta de instituciones antes de ofrecer autoservicio. La asociación por UUID requiere verificación humana. No hay invitaciones por correo.

Ejecutar [el guion](../qa/recorrido-roles.md#empresa). El cambio de rol o cámara se observa al actualizar el puesto. La base comprueba los permisos en cada operación. La preferencia de cámara solo controla la interfaz. Las políticas de laboratorio, la retención efectiva y los servicios de terceros requieren administración separada. Para retirar la interfaz, conservar datos y políticas hasta revisar el tratamiento de casos vinculados con la organización. No eliminar tablas ni mezclar historiales.
