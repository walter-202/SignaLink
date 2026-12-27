# ADR-003 · Atención mediada y servicio de inferencia separado

**Estado** · Implementado en QA aislada para diagnóstico sintético. Mantiene [ADR-001](ADR-001-browser-only-sign-pipeline.md) para las conversaciones y [ADR-002](ADR-002-multi-model-runtime.md) para el catálogo.

![Circuitos de ventanilla y servidor](../figures/AA-ventanilla.svg)

## Quién conduce la conversación

El personal de la institución inicia el trámite y sigue siendo responsable de aclarar el significado, verificar los requisitos y explicar el siguiente paso. La persona atendida elige el canal sin iniciar sesión. Una consulta privada sobre un contrato y una gestión pública de un documento pueden seguir la misma secuencia. Cambian las respuestas, el protocolo de intérpretes y los requisitos.

La vista compartida detiene la cámara y cubre la interfaz durante la elección. Es una ayuda visual para un puesto supervisado. Quien usa el equipo puede pulsar el botón de retorno. Antes de dejar un puesto desatendido se necesita una sesión separada o una segunda pantalla sin acceso al escritorio. La pantalla de elección no reemplaza la autenticación ni crea un expediente. El trámite activo, los mensajes confirmados y las observaciones siguen las reglas de persistencia existentes.

## Decisión de cómputo

1. **En cada puesto** se mantiene el reconocimiento básico local. Una pérdida del servidor de modelos no bloquea la interacción. La carga del expediente y el guardado siguen dependiendo de Supabase. Nunca convertir un resultado incierto en instrucciones de trámite.
2. **En un servidor de la institución** se puede mantener una copia de un ONNX compatible en memoria por proceso. El modelo se carga una vez. La PWA llama al servidor de aplicación y este genera una prueba fija. El navegador no decide la dirección del servicio, el modelo ni los datos que se procesan. La configuración inicial permite un solo trabajo en vuelo por instancia. Se rechaza el exceso sin acumular una cola de consultas antiguas.
3. **En el Laboratorio** se ensayan versiones sin sustituir el modelo del puesto. La evaluación lingüística con personas independientes, la cobertura básica, la regresión por variante y la aprobación de uso continúan siendo necesarias. El servicio no importa automáticamente pesos del panel ni reutiliza conversaciones para entrenamiento.

## Para habilitar un modelo mayor

- Primero probarlo con el [contrato privado](../../../services/inference/README.md). Un modelo con otras dimensiones, rasgos faciales, texto, audio o traducción continua necesita otro contrato y otra revisión.
- Medir con los equipos previstos por sede y luego con varias ventanillas simultáneas. Registrar tiempo p50 y p95 de extremo a extremo, rechazos por carga, RAM por réplica y coste por mil ventanas. Comparar contra el modelo local en iguales casos y signantes. Una ventana de 30 × 138 valores de cuatro bytes ocupa 16 560 bytes antes del transporte. La cifra no incluye pesos ni vídeo.
- Si la CPU compartida es insuficiente, evaluar réplicas o GPU con lotes de espera limitada. Probar primero un servidor de sede para medir latencia y continuidad sin depender de Internet para ese cálculo. Separar entrenamiento de inferencia. No dimensionar con el tiempo del modelo v4.
- Antes de cualquier uso en vivo, aprobar finalidad, consentimiento comprensible y revocable, aislamiento entre instituciones, ubicación de procesamiento, plazos de retención y auditoría sin contenido. Los vectores de movimiento siguen siendo sensibles. Definir una ruta nueva, con límites por sede, vencimiento y correlación de cada turno. Descartar respuestas tardías al cambiar de persona. Mantener teclado, intérprete y reconocimiento local.
- Solo entonces comparar una sugerencia remota opcional con la local en un piloto supervisado. Si falla, conservar lo escrito, evitar reenvíos automáticos y pedir aclaración. Ningún cambio de modelo debe aprobar trámites ni asignar validez lingüística por sí mismo.
