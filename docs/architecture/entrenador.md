# Entrenamiento neuronal en SignaLink

[Mapa de la PWA](README.md) · [Versiones del estudio](incremental.md) · [Entrenador](../../model-lab/neural/train_lsb.py) · [Migración de QA](../../supabase/migrations/20261226043155_signalink_training_neural_jobs.sql)

![Recorrido completo desde el panel hasta el archivo ONNX](figures/C-entrenador.svg)

## Qué puede hacer una persona revisora

En **Laboratorio → Entrenamiento → Red neuronal**, elegir una versión vigente de esquema v2 y entre 1 y 30 épocas. La versión es el número de dataset del titular. La revisión es el número de intento de entrenamiento de ese titular, incluidas las cancelaciones. El primer dataset puede llamarse v1 en la interfaz aunque su formato sea v2.

**Poner en cola** registra una solicitud. Un [proceso Python](../../model-lab/neural/worker.py) autenticado con la misma cuenta toma un trabajo. El navegador no necesita permanecer abierto. Cada invocación del proceso atiende un trabajo y termina. Si no hay proceso disponible el trabajo queda en cola. No se contrató GPU ni se instaló un servicio permanente. Usar **Actualizar trabajos** para consultar el estado y **Cancelar trabajo** si un proceso se interrumpe. Las tareas canceladas conservan su número. Una nueva ejecución crea otra revisión.

**Historial** muestra los resultados por dataset, incluidas la curva de pérdida, mejor época, métricas de prueba y F1 por clase. **Descargar ONNX** comprueba el SHA-256 calculado por PostgreSQL. **Etiquetas y métricas JSON** entrega el orden de salida, el contrato de entrada y las métricas. Conservar ambos archivos juntos. El clasificador de Atención continúa en LSB v4. Para activar un candidato se necesitan validación lingüística, calibración, aprobación y un mecanismo de reversión independiente.

## Cómo se entrena

![Red neuronal temporal y separación de datos](figures/D-red-temporal.svg)

1. El proceso lee hasta 32 muestras por petición. Comprueba identificadores, duplicados, separación de participantes y presencia de cada clase en los tres grupos. Los vídeos se quedan en el estudio. El proceso recibe datos derivados que también requieren privacidad. Trabaja con hasta 10 000 muestras y materializa los tensores en RAM.
2. [Preparación](../../model-lab/neural/train_lsb.py) interpola 30 instantes uniformes entre el inicio y el fin de cada toma, con 138 valores por instante. Sin reloj usa posiciones ordinales e informa cuántas muestras son antiguas. Esta interpolación debe realizarse antes de llamar al ONNX. Su entrada se llama `input`, float32 de forma `[1,30,138]`.
3. El grafo conserva media y desviación calculadas únicamente sobre entrenamiento. Limita los extremos a ±8 tras normalizar. Una proyección lineal de 138 a 16 y una convolución temporal de ancho 3 con ReLU conservan 30 posiciones. La media por bloques de 5 produce 96 valores. La capa final genera `logits` por clase. ONNX usa opset 17.
4. PyTorch usa dos hilos CPU, semilla 1543, lotes de hasta 32, AdamW a 0,005 y entropía cruzada. En cada intento se entrena desde cero con la versión completa. El [análisis incremental por centroides](incremental.md) sigue siendo otra herramienta. El entrenador no reanuda pesos anteriores.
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
