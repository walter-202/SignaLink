# Servicio privado de inferencia · QA

Permite ensayar un archivo ONNX en CPU sin descargarlo en cada equipo. El único acceso desde la aplicación es **Laboratorio → Administración → Accesos y recursos → Probar servidor**. El navegador envía un POST vacío. Next.js verifica la cuenta, lista del Laboratorio, personal activo y permiso de revisión. Genera después los datos de prueba. No hay un enlace con la cámara, el dictado o el texto de Atención.

## Arranque local

Desde la raíz del repositorio, con Python 3.12, el modelo v4 completo y las dependencias de la web instaladas, ejecuta en una terminal privada:

```sh
python3 -m venv .venv-inference
. .venv-inference/bin/activate
python -m pip install -r services/inference/requirements.txt httpx==0.28.1
export SIGNALINK_INFERENCE_TOKEN="$(python -c 'import secrets; print(secrets.token_hex(32))')"
export SIGNALINK_INFERENCE_URL=http://127.0.0.1:8817
python services/inference/server.py &
WORKER_PID=$!
```

Arranca la PWA en ese mismo entorno para compartir la configuración. Para una instalación permanente, usa el gestor de secretos y entrega el mismo valor privado a ambos procesos. Nunca uses variables NEXT_PUBLIC para credenciales. El token admite de 32 a 128 caracteres alfanuméricos, guiones o guiones bajos. Genera al menos 32 bytes aleatorios. Configura Supabase y la lista de acceso según [operación](../../docs/architecture/operacion.md).

Mantén el servicio en loopback. Si Next.js reside en otra máquina, utiliza un enlace privado HTTPS con control de acceso y un proxy que limite tamaños, frecuencia y tiempos. La URL identifica solo el origen. Protege el servicio de accesos desde Internet. No registres cabeceras, cuerpos ni resultados individuales. Una réplica aloja una sola sesión de ONNX Runtime. El proceso admite SIGNALINK_INFERENCE_PORT y SIGNALINK_INFERENCE_THREADS (de 1 a 4, valor inicial 1).

## Modelo y protocolo

- Sin configuración adicional se usa [la referencia v4](../../apps/web/public/models/lsb-reference-v4/model-card.json). Para otro modelo coloca una ficha externa y sus pesos en un directorio privado de solo lectura. Revisa la procedencia, el grafo y la licencia antes de instalarlo. Solo se admiten artefactos de confianza en un archivo ONNX autocontenido.
- Indica al servicio la ruta absoluta de la ficha en SIGNALINK_INFERENCE_CARD. Usa un identificador nuevo por versión, el nombre simple del archivo, sha256, classes y el mismo objeto input que v4. Añade featureSchema igual a lsb-v4-138-v1 y outputKind igual a logits. El grafo tiene una entrada input float32 [1,30,138] y una salida float32 [1,classes]. El servicio verifica huella y dimensiones y ejecuta un calentamiento antes de aceptar tráfico.
- En Next.js fija SIGNALINK_INFERENCE_SHA256 al SHA-256 autorizado de los pesos. Reinicia los procesos y comprueba modelo y clases. Para volver a v4 retira la ficha y la huella alternativas y reinicia. Si quitas la URL o la clave del servidor de aplicación, el diagnóstico queda deshabilitado.
- La ruta privada POST /v1/window acepta un token Bearer y application/octet-stream con Content-Length de 16 560 bytes en orden float32 little endian. El servicio devuelve índice de clase y metadatos. La ruta pública restringida POST /api/laboratorio/inferencia descarta ese índice. Solo remite el identificador, número de clases y tiempo de ejecución. Espera como máximo cinco segundos en la llamada de inferencia. El cliente permite nueve segundos para todo el recorrido.
- Si la instancia está ocupada devuelve 503 y Retry-After. No hay reintento automático. Un error de permisos, de contrato o de disponibilidad no cambia el modelo local.

## Reproducir pruebas

Con el servidor anterior activo, CHROMIUM apuntando al ejecutable de Chromium y un directorio opcional OFFICE_SHOTS para capturas, ejecuta desde la raíz:

```sh
python -m unittest discover -s services/inference
(cd apps/web && node qa/turn-guide.mjs)
(cd apps/web && RUN_INFERENCE_QA=1 node qa/studio-access.mjs)
kill "$WORKER_PID"
```

El adaptador de prueba ejecuta el manejador Next.js en Node y el servicio local real. Simula Supabase y el enrutamiento del navegador. Usa el modelo de referencia, no una cuenta real. La prueba de concurrencia mantiene una primera petición ocupada justo antes del cálculo y comprueba que la segunda reciba 503. Las 100 ejecuciones miden únicamente session.run tras el calentamiento. No permiten inferir precisión, latencia de red, capacidad multiusuario ni rendimiento de un modelo mayor.
