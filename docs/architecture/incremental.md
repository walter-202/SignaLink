# SignaLink · Preparación del aprendizaje incremental

[Arquitectura completa](README.md) · [Configuración](operacion.md) · [Migración v2](../../supabase/migrations/20261226042219_signalink_incremental_foundations.sql)

![Flujo de datos y límites de la automatización](figures/A-incremental.svg)

## Qué cambia

Antes, 58 glosas con 10 tomas por glosa no cabían en una sola versión. El nuevo límite operativo es 10 000 tomas aprobadas por versión. No implica que se hayan grabado ni que esa cantidad garantice precisión. Las versiones v1 conservan su formato. La migración 20261226042219 está aplicada en Supabase QA. Las pruebas de base y navegador tienen alcances diferentes, detallados a continuación.

| Pregunta | Decisión |
|---|---|
| ¿Qué se guarda? | En las tomas nuevas, una secuencia de hasta 100 filas de 138 valores y un reloj en ms estrictamente creciente. Para una duración conocida se usa el mayor de 33 ms y duración / 100. Sin duración fiable se conserva el intervalo de 100 ms. Es un objetivo, no una garantía de cadencia. |
| ¿Cómo se congela? | El servidor comprueba titular, rol, consentimiento, objeto de Storage, revisión, aprobación y origen sintético. Agrupa ids y metadatos ordenados, sin duplicar la matriz de características por versión. La operación se serializa por miembro. |
| ¿Cómo se lee? | [El lector](../../apps/web/src/features/model-lab/version-reader.ts) conserva lectura v1 y para v2 consulta hasta 32 tomas por RPC. Cada página vuelve a verificar identidad, revisión, acceso y disponibilidad de la versión. Al corregir una toma el mecanismo de retiro existente invalida las versiones relacionadas. El retiro no borra copias descargadas. |
| ¿Qué queda en el navegador? | El resumen todavía incluye todos los metadatos. La comparación reduce cada lote a vectores de 276 números. La exportación JSON acumula partes codificadas hasta formar un archivo. Un archivo grande puede agotar memoria en un móvil. Antes de escalar la exportación, medir el pico y habilitar una descarga por flujo o archivos independientes. |
| ¿Qué cambia en el panel? | Se pagina la revisión de clips. Los editores de variantes se montan al abrir la glosa y los códigos de participantes se muestran de 50 en 50. El resumen de aptitud se calcula sobre el conjunto completo. |
| ¿Qué se entrena? | Aprendizaje compara centroides. La pestaña [Red neuronal](entrenador.md) solicita entrenamiento PyTorch independiente. El ONNX v4 continúa intacto. La tabla de candidatos registra por titular la versión, el hash del artefacto y de las etiquetas, el modelo anterior, el perfil y el extractor. Solo un proceso administrativo de confianza puede escribir. No hay publicación automática. |

## Cuándo importa el tiempo

El [comparador temporal](../../apps/web/src/features/model-lab/training-models.ts) añade a las 138 medias el cambio entre la media de la segunda mitad y la de la primera. Divide por el punto medio del reloj real disponible, o por índice en tomas antiguas. Puede distinguir subir de bajar. Puede confundir dos trayectorias que comienzan y terminan en el mismo lugar y pierde detalle dentro de cada mitad. Deben evaluarse también oclusiones y manos ausentes.

Se rechaza el cruce de personas entre grupos. Validación queda reservada. El panel omite vecino más cercano si hay más de 200 000 pares entrenamiento × prueba y detiene la comparación local por encima de 500 000 pares clase × prueba. Estos límites de trabajo no equivalen a un presupuesto de tiempo garantizado.

## Pruebas reproducibles

Instalar las dependencias de prueba en un espacio aislado que resuelva los módulos desde el repositorio. Se usaron Node 24, PGlite 0.6.4, esbuild 0.28.2, playwright-core 1.66.1, Chromium 138 y los paquetes web del proyecto. Para Chromium definir `CHROMIUM` con la ruta al ejecutable. Para el ensayo ONNX se puede indicar `ORT_DIST` con la carpeta dist de onnxruntime-web 1.30.0 con el bundle all y sus WASM.

```sh
node apps/web/qa/incremental-db.mjs
node apps/web/qa/quality-check.mjs
node apps/web/qa/models-check.mjs
cd apps/web
node qa/incremental-panel.mjs
node qa/runtime-check.mjs
```

| Prueba | Resultado de la revisión |
|---|---|
| [PostgreSQL local](../../apps/web/qa/incremental-db.mjs) | Cuatro migraciones del estudio sobre un entorno efímero con sustitutos de Auth y Storage. Lectura de 580 tomas en 19 páginas, convivencia v1/v2, rechazo de tiempos inválidos y duplicados, aislamiento entre dos identidades y retiro de ambas versiones. |
| [Interfaz React aislada](../../apps/web/qa/incremental-panel.mjs) | Chromium a 1440 y 390 px con cliente sintético. 500 ejemplos de entrenamiento y 80 de prueba en dos sentidos opuestos. 40 aciertos por clasificador clásico y 80 para el temporal. Sin desbordamiento horizontal en la comparación. |
| [Escala del comparador](../../apps/web/qa/models-check.mjs) | 10 000 filas sintéticas reutilizadas, omisión del cálculo cuadrático y rechazo de la 10 001. Es una prueba funcional, no una medición de RAM con 10 000 vídeos. |
| [ONNX v4](../../apps/web/qa/runtime-check.mjs) | SHA-256 verificado. Una entrada artificial fija, WASM de un hilo, 5 llamadas de calentamiento y 30 medidas por corrida. Medianas de 9,6 y 7,7 ms. Percentiles 95 de 13,1 y 21,8 ms. Inicialización de sesión de 793 y 725 ms. Se excluyen descarga, cámara, MediaPipe y render. WebGPU no obtuvo adaptador. |

## Aprendizaje · qué grabar a continuación

![Cómo se calcula el cambio de aciertos y cómo se decide qué revisar](figures/B-aprendizaje.svg)

En Laboratorio → Entrenamiento → Aprendizaje, selecciona el dataset actual, la versión anterior y una meta. **Calcular prioridades** procesa la versión completa, independientemente de los filtros de Cobertura. Con **Sin base** se presenta el estado actual y se omite la comparación. Para repetir el análisis con una versión anterior aún vigente, selecciónala en el control Dataset.

- El [comparador incremental](../../apps/web/src/features/model-lab/training-learning.ts) exige que la base esté contenida en la versión actual con el mismo hash de vídeo, glosa, participante y grupo. Rechaza identidades en grupos distintos y muestras duplicadas. La [vista](../../apps/web/src/features/model-lab/TrainingLearning.tsx) vuelve a comprobar que ambas versiones sigan disponibles antes de presentar los resultados.
- Cada toma de entrenamiento aporta un vector de 276 valores. Se reconstruye el centroide anterior en memoria y se combina con el bloque nuevo según el tamaño de cada grupo. Por ejemplo, 40 tomas antiguas y 10 nuevas pesan 80 % y 20 %. No se guarda ningún peso entrenado en la PWA.
- La evaluación usa validación. La comparación entre versiones solo cuenta aciertos sobre las mismas tomas comunes de clases entrenadas en ambas. Un descenso de un acierto ya dispara una alerta. **No es una prueba de significación estadística.** Cuando faltan datos se muestra un guion. Los datos de prueba se excluyen del aprendizaje y del cálculo de prioridades.
- Se priorizan caídas, glosas sin entrenamiento, confusiones, diversidad de participantes, tomas faltantes y ausencia de validación. Las glosas ausentes de todo el conjunto requieren un catálogo objetivo. La diversidad mínima de dos personas es una regla operativa. La cifra no garantiza representatividad.
- El algoritmo consume datos ya etiquetados y señala qué revisar. La pestaña Red neuronal ya permite [reutilizar pesos y comprobar regresiones](entrenador.md#ajuste-incremental). La [revisión activa](entrenador.md#aprendizaje-activo-y-memoria-adaptativa) ordena tomas sin etiquetar por la dificultad del grupo correspondiente. Quedan pendientes el cálculo de incertidumbre por vídeo individual, la publicación de modelos y el retorno a pesos previos. Seleccionar un dataset anterior solo cambia la evaluación del laboratorio.

### Reproducir estas pruebas

Desde la raíz ejecutar `node apps/web/qa/learning-check.mjs` y desde `apps/web` ejecutar `node qa/learning-panel.mjs` con los requisitos de Chromium indicados arriba. La variable `SIGNALINK_CAPTURE=1` habilita capturas sintéticas en el directorio de ejecución. Mantener los archivos locales fuera del commit.

| Entorno | Qué quedó probado | Límite |
|---|---|---|
| Supabase QA compartido | [Transacción reversible](../../apps/web/qa/learning-transaction.sql) con dos identidades de prueba, 128 análisis y decisiones, 4 páginas, aislamiento y retiro. Tras revertir quedaron 0 miembros, tomas, versiones y candidatos en el estudio. | Prueba SQL del rol authenticated. Se simuló la versión congelada porque no se subió vídeo. Se comprobó que la congelación real rechaza archivos ausentes. Sin login ni sesión web. Ejecutar solo en QA, como bloque completo. |
| Chromium 138 | Componente React aislado a 1440 y 390 px, con respuestas simuladas de Supabase. Al añadir 360 tomas artificiales cambió la clasificación de una de dos glosas ficticias. El panel señaló 10/10 → 0/10 sobre las mismas 10 muestras de esa glosa y mantuvo 10/10 en la otra. | El ensayo fuerza un deterioro. No mide el ONNX, el rendimiento de LSB ni una sesión de la PWA completa. |

## Qué falta antes de activar otra versión

1. Probar con cuentas desechables, vídeo autorizado y la PWA completa contra QA. Repetir el retiro mientras se lee, medir bytes por página, latencia, bloqueo de congelación concurrente y memoria. Conservar v1 para clientes anteriores. Evitar exportar v2 desde un cliente anterior, que solo entiende el JSON completo.
2. Reservar personas por grupo y fijar un conjunto de prueba independiente. Medir por glosa, región y dispositivo. Comparar modelos con muestras antiguas autorizadas y nuevas. Retirar de futuros trabajos las tomas revocadas y auditar los modelos derivados.
3. Validar el [entrenador y la cola](entrenador.md) con datos autorizados de participantes reales. Antes de habilitar un candidato comprobar la procedencia de toda la cadena, la vigencia de permisos, el mapa de clases y la calidad lingüística.
4. Probar en móviles físicos con la cámara y el avatar. El ensayo de navegador solo sugiere estudiar WebGPU si coincide la primera clase, la diferencia absoluta máxima de logits no supera 0,001 y el p95 baja más del 20 %. Son umbrales exploratorios. Una entrada artificial no certifica paridad. Mantener WASM hasta tener mediciones representativas y una ruta de reversión.
