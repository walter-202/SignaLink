# Aplicación web

PWA de SignaLink para atención, historial y estudio de señas. Consulta los [seis diagramas](../../docs/architecture/README.md) y la [guía de operación de QA](../../docs/architecture/operacion.md) para configurar modelos y permisos.

El [servidor privado opcional](../../services/inference/README.md) permite probar modelos desde Laboratorio con datos sintéticos. Atención sigue funcionando con inferencia local.

## Ejecutar localmente

Desde la raíz del repositorio:

```bash
pnpm install --frozen-lockfile
pnpm dev:web
```

Abre `http://localhost:3000`. La ruta `/` redirige a `/atender`.

## Vistas

- **`/login`**: acceso de personal con correo y contraseña de Supabase Auth. La aplicación no ofrece registro público.
- **`/atender`**: atención activa guardada, cámara y landmarks locales opcionales, captura LSB continua experimental con ONNX, transcripción editable y confirmación humana, conversación, respuestas escritas o dictadas, frases frecuentes, observaciones, catálogo de saludos documentados y vista previa 3D bajo demanda.
- **Guía de turno en `/atender`**. Durante una atención activa sin trabajo pendiente, elige **Guiar solicitud de turno**. La persona revisa su solicitud y puede pedir aclaraciones o un intérprete antes de confirmar que entendió. La guía no reserva turnos. Consulta el [flujo y sus límites de persistencia](../../docs/architecture/README.md#turno).
- **`/historial`**: búsqueda, filtros por estado y fecha, paginación, resumen de conversaciones guardadas, detalle y reapertura confirmada.
- **`/laboratorio`** · Estudio privado con [catálogo de atención bidireccional](../../docs/architecture/README.md#catalogo-atencion), control de calidad, revisión, versiones y panel de entrenamiento. Requiere permisos adicionales.

La interfaz se adapta a móvil, incluye navegación por teclado, etiquetas para controles, estados accesibles, opción de contraste alto y respeto por `prefers-reduced-motion`.

## Límites del MVP

En `/atender` la cámara usa `getUserMedia` a través de un adaptador y solo se activa con una acción explícita. La vista previa no se graba, no se envía a un servidor y se libera al detenerla, al cambiar de atención o al finalizar la sesión. Si el permiso se deniega o no hay cámara, el personal puede escribir la respuesta. El modelo LSB de referencia v4 se carga automáticamente: clasifica segmentos aislados de 30 frames (~1 s a ~30 fps) y 58 etiquetas. El modo continuo segmenta por movimiento y acumula etiquetas en un borrador editable, pero no traduce frases continuas ni cubre LSB general; cada frase requiere confirmación humana. Se descarga desde el mismo origen con runtime WASM local; sus resultados requieren revisión humana. La atribución MIT está en `public/models/lsb-reference-v4/`, pero la procedencia/licencia de los datos de entrenamiento no se documenta por separado.

El catálogo Español → LSB ofrece 19 saludos documentados en el Módulo 1 del curso de LSB. Solo resuelve una etiqueta o alias que coincide con la frase completa tras normalizar acentos, mayúsculas y puntuación Unicode; no traduce frases ni usa el clasificador de cámara. No redistribuye las ilustraciones del PDF ni inventa glosas. El avatar 3D trae un clip propio de «Hola» marcado provisional, pendiente de revisión por una persona competente en LSB. El GLB de referencia V5.32 ocupa 14 002 348 bytes. El resolutor distingue el saludo de los clips técnicos de dactilología. `NEXT_PUBLIC_LSB_AVATAR_MODEL_URL=off` desactiva el modelo incluido; una ruta personalizada solo se carga cuando se solicita una expresión con clip asociado. El GLB local se puede probar en el navegador hasta 25 MB y no se envía a un servidor.

El dictado usa Web Speech API del navegador cuando está disponible, con `es-BO`; el texto final se agrega al borrador y requiere revisión antes del envío. La aplicación no envía el audio a un endpoint propio, aunque el navegador o su proveedor pueden procesarlo según su implementación y políticas. Si el dictado no está disponible o falla, el personal puede escribir la respuesta. Las atenciones, respuestas, mensajes revisados y observaciones se guardan en Supabase. En Atención no se guarda la cámara. El Estudio permite subir grabaciones consentidas y conservar características derivadas en un espacio privado.

La imagen del avatar que se muestra antes de cargar el GLB es un recurso generado para la interfaz. No representa personas usuarias ni contenido lingüístico validado.

## Landmarks locales

La feature `sign-recognition` carga MediaPipe Holistic bajo demanda, procesa la vista previa en el navegador y dibuja pose y manos sobre un canvas. No envía video, frames ni landmarks a Supabase ni a un endpoint propio. La detección se puede desactivar desde ajustes o con `NEXT_PUBLIC_SIGN_LANDMARKS=off`; los tests E2E la desactivan para evitar descargar el modelo.

El paquete fijado `@mediapipe/tasks-vision@1.1.1` incluye los binarios WASM. Antes de iniciar desarrollo o producción, `scripts/copy-mediapipe-wasm.mjs` copia las variantes SIMD y no-SIMD a `public/mediapipe/wasm`; la app las sirve desde su propio origen, sin depender de jsDelivr. Para reproducir QA, [prepara Holistic con versión, tamaño y hash fijados](../../docs/architecture/operacion.md). El segmentador continuo detecta movimiento, recoge 30 vectores de 138 valores a intervalos de 33 ms y aplica un cooldown antes de buscar otra seña. El adaptador ONNX se carga automáticamente y verifica el SHA-256 antes de inferir. El detalle del artefacto, los límites y la comparación con alternativas está en [sign-model-options.md](../../docs/research/sign-model-options.md).

La decisión y sus límites están documentados en el [ADR-001](../../docs/architecture/adr/ADR-001-browser-only-sign-pipeline.md) y la investigación en [browser-sign-recognition.md](../../docs/research/browser-sign-recognition.md).

## Estructura

```text
src/
  app/                         # App Router y estilos globales
  components/                  # Shell, controles y feedback compartidos
  design-system/               # Tokens de color y superficie
  features/
    attention/                 # Captura, conversación, respuesta y estado de sesión
    avatar/                    # Visor GLB reutilizado en la vista previa
    lsb-catalog/               # Catálogo exacto de saludos, fuentes y estado de revisión
    camera/                    # Puerto y adaptador de getUserMedia
    communication/             # Puerto de voz, adaptador de navegador y controles
    procedure-history/          # Dominio, fixtures, filtros y vista de historial
    sign-recognition/          # MediaPipe, features por fotograma y overlay local
tests/
  e2e/                         # Flujos de navegador con Playwright
```

La interfaz usa Next.js, TypeScript, Tailwind CSS 4, configuración compatible con shadcn/ui, Radix UI, Lucide, Zustand y Zod. Los controles de diálogo, selección y pestañas se basan en primitivas Radix con estilos propios del producto.

## Conexión con Supabase

El inicio de sesión y la sesión SSR usan `@supabase/ssr`, cookies y `getClaims()` para verificar al personal en páginas protegidas. `src/proxy.ts` renueva la sesión y protege `/atender`, `/historial` y `/laboratorio`; el layout vuelve a verificar la identidad. El cliente del navegador solo usa la URL y publishable key. Nunca se incluye una clave `service_role` o `sb_secret` en el frontend.

El esquema inicial está en `supabase/migrations/`. Se aplicó al proyecto `la-voz-de-tus-manos` en `sa-east-1`. `attentions`, `attention_messages` y `staff_access` tienen RLS habilitado. Solo las cuentas incluidas en `staff_access` pueden entrar; cada miembro autorizado ve sus propios registros. Los mensajes no se pueden modificar desde la app y no se permite leer ni escribir como usuario anónimo. El estudio utiliza tablas y políticas propias para las grabaciones, revisiones y versiones.

Para ejecutar localmente, copia `apps/web/.env.example` a `apps/web/.env.local` y configura `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` con los valores del diálogo **Connect**; luego reinicia `pnpm dev:web`. Mantén el archivo local fuera de Git. Crea o invita cada cuenta desde **Supabase Dashboard → Authentication → Users** y habilítala desde el SQL Editor; la tabla de autorización no admite cambios desde la app:

```sql
insert into public.staff_access (user_id, display_name)
select id, 'Nombre del personal'
from auth.users
where email = 'persona@institucion.bo'
on conflict (user_id) do update
set display_name = excluded.display_name, is_active = true;
```

Luego el personal inicia sesión en `/login`. No compartas claves secretas para que otra persona pueda ejecutar la app.

La política de RLS actual separa la información por cuenta de personal. Para compartir atenciones entre varias cuentas de una misma institución se añadirá un modelo explícito de organización y membresías antes de abrir ese acceso; no se usa una política amplia para todos los usuarios autenticados.

## Servicios y siguiente integración

La comunicación por voz sigue un puerto de aplicación (`SpeechRecognitionService`) con un adaptador para Web Speech API. El compositor depende del contrato y el proveedor de la vista conecta el adaptador del navegador; en pruebas se sustituye por un servicio falso. El adaptador maneja el idioma `es-BO`, resultados parciales y finales, pausa/reinicio de sesión, permisos denegados y errores de disponibilidad.

La cámara sigue un puerto equivalente (`CameraService`) con un adaptador de `getUserMedia`. El hook de presentación gestiona estados de solicitud, permiso denegado, cámara no disponible, detención explícita y liberación de pistas. `sign-recognition` detecta landmarks localmente y define un puerto de clasificador, con adaptador ONNX Runtime Web/WASM para el baseline LSB v4.

Las siguientes integraciones se añadirán detrás de contratos equivalentes, en este orden:

1. **Evaluación del clasificador LSB:** comprobar paridad con Python, medir rendimiento en móvil/CPU/WebGPU y validar por signante y medir errores de segmentación y acumulación de etiquetas.
2. **Colaboración institucional:** organizaciones, membresías administradas y permisos para que el personal autorizado comparta el historial sin mezclar instituciones.
3. **Privacidad operativa:** acordar retención y borrado de conversaciones antes de un piloto con datos reales; ahora se guarda texto de conversación y notas por cuenta.
4. **Persistencia y contenido:** catálogo remoto versionado de modelos y recursos LSB cuando estén aprobados, manteniendo la vista previa de cámara fuera del almacenamiento por defecto.

El dictado del navegador puede usar procesamiento del proveedor del navegador; no es una garantía de inferencia local. El modelo LSB actual es un baseline experimental; antes de un piloto se deben validar sus datos, exactitud, calibración y rendimiento en dispositivos reales.

## Verificación

Desde la raíz del repositorio:

```bash
pnpm lint:web
pnpm test:web
pnpm build:web
pnpm e2e:web
```

Los tests E2E requieren Chromium disponible para Playwright. Si Chromium ya está instalado en el sistema, se puede indicar su ruta con `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. La validación manual visual del prototipo se realiza con `agent-browser` y está documentada en [`design-qa.md`](../../design-qa.md).

## Visor GLB y referencia externa

El visor conserva la posibilidad de cargar modelos GLB locales y reproducir sus clips. El flujo de controles se estudió a partir de [IVILSB_FRONTEND](https://github.com/MayOnesita/IVILSB/tree/master/IVILSB_FRONTEND). Ese repositorio no declara una licencia de reutilización; no se copian sus componentes ni recursos.
