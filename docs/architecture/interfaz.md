# Interfaz institucional · decisiones de diseño y código

[Diagrama de capas](figures/AD-interfaz.svg) · [Manual](../manual-usuario.md#institucion) · [Prueba de escritorio y móvil](../qa/recorrido-roles.md#empresa)

## Arquitectura actual

La aplicación agrupa el código por capacidad de negocio en `src/features`. Atención, Historial, Empresa y Laboratorio tienen responsabilidades distintas. Este criterio se acerca a **Screaming Architecture**. La estructura aún varía entre módulos. Se conservan las rutas de Next en `src/app` y las piezas transversales en `src/components`. **Atomic Design** es útil para controles compartidos, sin obligar a distribuir un flujo empresarial en carpetas de átomos, moléculas y organismos.

| Responsabilidad | Lugar | Decisión |
| --- | --- | --- |
| Navegación global | `components/layout/WorkspaceNavigation.tsx`, `useMobileMenu.ts` | Los grupos consultan `canOpen`. El panel móvil limita el foco, responde a Escape y lo devuelve al disparador. |
| Controles comunes | `components/ui`, `design-system/tokens.css` | Botones, diálogos, selectores y variables de color. Los controles nativos de los filtros conservan soporte de teclado. |
| Composición por ruta | `features/enterprise/Operations.tsx`, `Management.tsx` | Los componentes coordinan el estado. Solicitudes y Auditoría tienen entradas de página separadas. |
| Presentación | `features/enterprise/presentation` | Cabecera, listas, formularios, tarjetas y filtros. Las tarjetas no consultan Supabase. |
| Aplicación | `features/enterprise/application` | `useActivity` conserva el índice por referencia al conjunto de casos. `useCatalogEditor` coordina cambios, validación, confirmación y guardado. |
| Dominio | `features/enterprise/domain` | Búsqueda sin acentos, fechas de Bolivia, estadísticas, edición de configuración y listas inmutables. Funciones sin React, red ni DOM. |
| Integración | `context.tsx`, `infrastructure/exportReport.ts` | El proveedor centraliza `enterprise_qa` y la revisión del servidor. El adaptador CSV selecciona columnas permitidas y protege celdas de texto. |

La base aplica los permisos. La navegación solo comunica las operaciones disponibles. El laboratorio conserva su autorización específica. La separación visual no cambia políticas de acceso.

## Qué cambió para el personal

1. El menú agrupa atención, gestión e institución. La sección activa conserva texto e icono legibles. En el móvil, comprueba Escape, el retorno de foco y el acceso por teclado.
2. En Administración, la lista permite buscar por sede, nombre o rol, filtrar por estado y limpiar la búsqueda. Tras cancelar, el foco vuelve al control de edición. Los avisos de guardado se muestran en la cabecera sin tapar la última fila.
3. Sin reconocimiento autorizado, el puesto utiliza dos columnas de conversación y respuesta en escritorio. En teléfono reduce el espacio del chat vacío. La opción de cámara desaparece también de los accesos rápidos.
4. Solicitudes identifica el único caso abierto sin recortar su referencia. Si hay varios casos elegibles conserva el selector. El destino sigue recibiendo un aviso limitado.
5. Los filtros avanzados se despliegan a demanda. Los criterios aplicados quedan visibles al plegarlos. Un intervalo invertido bloquea el informe. Un resultado vacío deshabilita la descarga.

## Rendimiento y reproducción

Desde `apps/web`, ejecutar `node qa/enterprise-domain.mjs` y `node qa/enterprise-perf.mjs`. Se usan Node 24 y esbuild. La prueba compara el algoritmo anterior de `9dd1798` y el nuevo índice con 500 registros sintéticos y 80 búsquedas, incluidas consultas sin acento. Comprueba primero la equivalencia de totales, tiempos, ranking y carga por funcionario. Alterna el orden de ejecución 11 veces e incluye la construcción del índice en cada lote. Reportar la mediana local. La prueba excluye renderizado de React, latencia de red, descargas y consultas de Supabase.

Al cambiar los casos se reconstruye el índice. Al escribir se reutilizan los textos y fechas normalizados. La agregación recorre las coincidencias una sola vez. Las vistas siguen limitadas a 500 casos. Con mayor volumen hará falta separar conteos remotos, paginación y consulta de catálogos para que una actualización no reconstruya todo el conjunto.

<a id="modulos"></a>
## Cámara, laboratorio y lecturas empresariales

![Controles, tareas y consultas](figures/AE-modulos.svg)

| Capacidad | Punto de entrada | Decisión de diseño |
| --- | --- | --- |
| Atención | `CameraPanel` y `CameraSettings` | La vista muestra los controles y conserva la alternativa escrita. `useCameraPreview` conecta el elemento de vídeo, descarta respuestas tardías de reproducción y devuelve el foco al detener. El servicio de cámara mantiene la propiedad de las pistas. |
| Reconocimiento | `useSignCapture` | Coordina la detección, el progreso y el estado de captura. `prepareClassifier` libera una sola vez la instancia aunque termine de inicializarse después de cancelar. Cambiar de caso corta la captura. |
| Red neuronal | `TrainingNeural` y `TrainingPlan` | React carga la vista al abrir la pestaña. `useTrainingJobs` evita el doble envío local, controla el historial y descarta lecturas obsoletas. El bloqueo de una pestaña por sí solo no coordina operadores distintos. |
| Datos de entrenamiento | `training-repository.ts` y `neural-files.ts` | Consulta historial y revisiones base en paralelo. Conserva las validaciones de comparación y la verificación SHA-256 de la descarga ONNX. Los paneles de cobertura, prioridades, memoria y comparación se pueden probar de forma independiente. |
| Empresa | `workspace-repository.ts` | La ruta elige el contenido del resumen. El proveedor espera el ámbito correcto antes de abrir el siguiente módulo. La base comprueba la identidad y el rol en todas las lecturas. |

### Qué viaja al abrir cada pantalla

En PostgreSQL aislado con PGlite, seis identidades simuladas, dos organizaciones y tres sucursales, se crearon y cerraron 500 casos mediante el ciclo normal. Se midió con `Buffer.byteLength(JSON.stringify(snapshot))` el resultado de la misma cuenta administradora. El tamaño exacto depende del catálogo, los identificadores y las fechas.

| Ruta | Alcance | Contenido | Bytes sin comprimir en el ensayo |
| --- | --- | --- | ---: |
| Informes y paneles institucionales | `full` | Instantánea por rol, hasta 500 casos, 200 solicitudes y 100 eventos | 161 801 |
| Atención | `desk` | Organización, configuración, sede asignada, contador, trámites y frases | 709 |
| Historial y Laboratorio | `shell` | Organización, configuración, sede y contador | 599 |

Las lecturas ligeras conservan el contrato de las listas con arreglos vacíos. El contador usa el mismo alcance y tope de 200 solicitudes abiertas que el menú completo. Historial y Laboratorio siguen haciendo sus propias consultas. Los bytes excluyen esas llamadas, cabeceras y compresión. El ensayo no mide latencia, memoria de React ni consumo de inferencia. Una versión anterior de la función que ignore el alcance seguirá devolviendo el resumen completo.

### Despliegue y tareas pendientes

La migración institucional de esta rama está pendiente de validación remota. Si ya existiera aplicada en otro entorno, preparar una migración posterior de la función antes de promover el cambio. Evitar repetir el alta de tablas.

- Perfilar el renderizado de `useSignCapture` con vídeo y ONNX reales antes de rediseñar las suscripciones. Contrastar equipos modestos, modo sin conexión y una PWA instalada.
- Validar la compilación de Next, la carga diferida y los estilos finales con Tailwind. Verificar sesiones reales y latencia de Supabase QA. Repetir con usuarios de LSB y personal de ventanilla.
- Sustituir el resumen de informes por paginación y agregados del servidor si una oficina supera los 500 casos. Mantener el alcance por rol.
