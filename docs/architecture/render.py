"""Generate the architecture plates with Python 3, no third-party dependencies."""
from pathlib import Path
from xml.sax.saxutils import escape as e
import math,sys

out=Path(__file__).resolve().parent/'figures'
out.mkdir(exist_ok=True)
ink='#142f47'
muted='#456176'
colors=['#08766f','#315eaa','#a55712','#7444a0','#a63d50']
tints=['#e3f5ef','#eaf1ff','#fff1df','#f2eafa','#ffebef']
def box(x,y,w,h,fill='white',stroke='none',r=14,sw=1.5):
 a.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')
def txt(x,y,s,z=18,col=ink,b=False,anchor='start'):
 a.append(f'<text x="{x}" y="{y}" font-size="{z}" font-weight="{700 if b else 400}" fill="{col}" text-anchor="{anchor}">{e(s)}</text>')
def mid(x,y,s,z=18,col=ink,b=False):txt(x,y,s,z,col,b,'middle')
def line(x,y,X,Y,c=muted,w=2,end=False,dash=False):
 arrow=' marker-end="url(#arrow)"' if end else ''
 dots=' stroke-dasharray="4 5"' if dash else ''
 a.append(f'<path d="M{x},{y} L{X},{Y}" stroke="{c}" stroke-width="{w}"{arrow}{dots}/>')
def begin(n,title,sub):
 global a
 a=['<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="820" viewBox="0 0 1200 820" font-family="DejaVu Sans, sans-serif" role="img">',
 '<title>'+e(title)+'</title><desc>'+e(sub)+'</desc>',
 '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#456176"/></marker></defs>']
 box(0,0,1200,820,'#fcfdfd',r=0)
 box(0,0,1200,8,colors[0],r=0)
 txt(45,49,'SIGNALINK     /     LA VOZ DE TUS MANOS                                     ARQUITECTURA    ·    QA',15,colors[0],True)
 txt(1153,49,f'{n:02d}  /  06' if n>0 else ('ANEXO  '+ ('A' + chr(65-n-26) if n <= -26 else 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[-n])),16,muted,True,'end')
 txt(43,101,title,37,ink,True)
 txt(45,138,sub,19,muted)
def finish(key,concern):
 box(42,733,1116,61,'#152f46',r=12)
 txt(63,770,'PARA REVISAR',15,'#8fe4cf',True)
 txt(230,771,concern,17,'white')
 a.append('</svg>')
 content='\n'.join(a)+'\n'
 p=out/(key+'.svg')
 if '--check' in sys.argv:
  if not p.exists() or p.read_text(encoding='utf8')!=content:sys.exit('Regenerar '+str(p))
 else:p.write_text(content,encoding='utf8')
def tile(x,y,w,h,name,notes,c):
 box(x,y,w,h,tints[c],colors[c],12)
 mid(x+w/2,y+32,name,19,colors[c],True)
 for i,s in enumerate(notes):mid(x+w/2,y+60+i*24,s,16)
def lane(y,label,items,split=None):
 txt(46,y+16,label,16,muted,True)
 n=len(items);gap=37;w=(1104-(n-1)*gap)/n
 for i,(t,b,c) in enumerate(items):
  x=48+i*(w+gap)
  tile(x,y+31,w,109,t,b.split('|'),c)
  if i==split:mid(x-gap/2,y+92,'o',18,muted,True)
  elif i and split!=-1:line(x-gap+5,y+86,x-5,y+86,end=True)
def triplet(n,key,title,subtitle,rows,foot,split_last=None):
 begin(n,title,subtitle)
 for i,(label,items) in enumerate(rows):lane(175+i*185,label,items,split_last if i==2 else None)
 finish(key,foot)
triplet(1,'01-sistema','Qué procesa cada parte de SignaLink',
 'La PWA separa la atención al público del estudio de señas. Solo el estudio permite guardar video.',[
 ('A   /   ACCESO AL ESPACIO DE TRABAJO',[
 ('Personal','Correo y contraseña|en /login',1),('Supabase Auth','Sesión en cookies|y verificación SSR',3),('Acceso activo','staff_access|y control de ruta',2),('Inicio por rol','Sede y permisos|Ver anexo AC',0)]),
 ('B   /   ATENCIÓN   ·   VIDEO LOCAL',[
 ('Cámara voluntaria','Manos y postura|sin micrófono',1),('Inferencia local','MediaPipe Holistic|y ONNX Runtime Web',0),('Revisión humana','Corregir el borrador|y confirmar la frase',2),('PostgreSQL','Mensaje confirmado|y atención del titular',3)]),
 ('C   /   LABORATORIO   ·   ACCESO RESTRINGIDO',[
 ('Estudio','Permiso registrado|y toma sin audio',1),('Storage privado','Video de la toma|y huella SHA-256',3),('Control y glosa','Análisis local y decisión|de la persona revisora',2),('Dataset y panel','Versión congelada|y comparación local',0)])],
 '¿Quién puede ver las tomas y quién debería aprobarlas antes de entrenar?')

begin(2,'De la cámara a 138 valores por cuadro','MediaPipe identifica puntos. El preprocesador de LSB transforma sus coordenadas antes de llamar al clasificador.')
lane(169,'A   /   ADQUISICIÓN Y DETECCIÓN',[
 ('Cámara','Video frontal|permiso explícito',1),('Ritmo objetivo','Vista de 4, 5 o 10 Hz|captura cada 33 ms',1),('Holistic','Worker opcional|o hilo principal',0),('Puntos visibles','Hasta 21 por mano|y 33 de postura',0)])
txt(46,362,'B   /   ORDEN EXACTO DEL VECTOR   ·   ÍNDICES DESDE CERO',16,muted,True)
x=48
for j,(n,c,l,idx) in enumerate([(42,1,'XY derecha','0–41'),(21,0,'Distancias','42–62'),(12,2,'Ángulos','63–74'),(42,1,'XY izquierda','75–116'),(21,0,'Distancias','117–137')]):
 w=8*n
 box(x,388,w-3,92,tints[c],colors[c],6)
 for k in range(n):box(x+2+8*k,392,5,12,colors[c],r=1)
 mid(x+w/2,433,l,15,colors[c],True);mid(x+w/2,462,idx,16)
 x+=w
mid(600,512,'42  +  21  +  12  +  42  +  21  =  138 valores float32 por fotograma',20,ink,True)
for i,(label,body,c) in enumerate([('Posición relativa',['Se resta el mínimo X e Y','de cada mano por separado.'],1),('Distancia a la nariz',['Se mide en el plano de la imagen.','Una mano ausente aporta ceros.'],0),('Postura',['Ángulo de los puntos 11 a 22','respecto a la nariz, dividido por 2π.'],2)]):
 tile(48+i*376,558,352,123,label,body,c)
finish('02-entrada','¿Una mano borrosa o fuera del encuadre deja suficientes puntos para clasificar?')

begin(3,'Dentro del Transformer boliviano v4','Grafo ONNX verificado. Las formas omiten el lote de 1. Las matrices coloreadas ilustran dimensiones, no pesos.')
tile(46,180,270,100,'Ventana de entrada',['30 cuadros × 138 valores','16 560 bytes en float32'],1)
tile(46,316,270,101,'Proyección inicial',['138 → 138 por cuadro','+ posición de 30 × 138'],1)
line(181,282,181,312,end=True)
for j in range(30):
 for k in range(7):box(50+8.8*j,450+17*k,7,14,['#aec9f5','#80b5cd','#f7ce9f','#c9b6ea','#addfd3'][(j*j+k+j*k)%5],r=1)
mid(181,595,'30 pasos temporales',16,muted,True)
mid(181,625,'La ventana conserva el orden',15,muted);mid(181,647,'hasta la capa de salida.',15,muted)
box(355,163,498,539,'#f1f5f7','#a1b2bf',19)
mid(604,198,'BLOQUE CODIFICADOR    × 2',17,ink,True)
line(317,365,351,365,end=True)
for i,(key,shape) in enumerate([('Q','138 × 30'),('Kᵀ','30 × 138'),('V','138 × 30')]):
 x=375+i*157;box(x,220,144,70,tints[1],colors[1],10);mid(x+72,247,key,18,colors[1],True);mid(x+72,275,shape,16)
 line(x+72,292,x+72,315,end=True)
box(375,318,458,110,tints[2],colors[2])
mid(604,348,'Autoatención de 8 cabezas',19,colors[2],True)
mid(604,378,'softmax(Q · Kᵀ / √30) · V',20)
mid(604,406,'Cada cabeza puntúa 138 × 138 relaciones.',16)
line(604,430,604,450,end=True)
box(375,453,458,68,tints[0],colors[0])
mid(604,481,'Proyección 1 104 → 138',18,colors[0],True)
mid(604,505,'Suma residual y normalización',16)
line(604,523,604,546,end=True)
tile(375,549,458,108,'Red densa con ReLU',['138 → 552 → 138','Suma residual y normalización'],3)
line(854,365,886,365,end=True)
tile(890,308,266,114,'Salida del grafo',['30 × 138 → 4 140','Capa lineal → 58 logits'],1)
line(1023,424,1023,461,end=True)
tile(890,464,266,109,'Aplicación web',['Softmax y umbral de 0,50','Revisión de la propuesta'],0)
mid(1023,219,'1 796 404',27,ink,True);mid(1023,245,'valores inicializados',16,muted)
mid(1023,634,'El archivo ONNX ocupa',16,muted);mid(1023,658,'7 206 466 bytes.',17,ink,True)
finish('03-transformer','¿Cuánto cuestan las proyecciones Q, K y V frente a la detección de puntos?')

triplet(4,'04-atencion','Cómo se confirma una conversación',
 'Tres recorridos de la atención. El personal controla el envío y puede continuar por escrito si la cámara falla.',[
 ('A   /   SEÑAS HACIA TEXTO',[
 ('Movimiento','Dos intervalos activos|inician la ventana',1),('Segmento','30 cuadros y mano|en al menos 15',0),('Propuesta','Filtrar incertidumbre|y repeticiones rápidas',2),('Mensaje','Editar y confirmar|antes de guardar',3)]),
 ('B   /   RESPUESTA DEL PERSONAL',[
 ('Borrador','Teclado, frase frecuente|o dictado es-BO',1),('Catálogo LSB','Buscar la expresión|o su alias completo',0),('Identificador','Comprobar si existe|el clip correspondiente',2),('Avatar 3D','Reproducir a solicitud|o conservar el texto',3)]),
 ('C   /   HISTORIAL Y ESCRITURAS SIMULTÁNEAS',[
 ('Atención activa','Identificador y marca|de inicio de sesión',1),('Escritura','Comprobar estado|y revisión de notas',0),('Conflicto','Actualizar la vista|y revisar el borrador',2),('Reapertura','Una nueva sesión invalida|envíos de la anterior',3)])],
 '¿Dónde debe intervenir el personal al detectar un duplicado o una edición simultánea?')

triplet(5,'05-estudio','Cómo se construye una versión de datos',
 'La intención de atención, la glosa lingüística y la variante regional son campos distintos.',[
 ('A   /   CAPTURA VOLUNTARIA',[
 ('Participante','Código estable, permiso|y departamento',1),('Grabación','Hasta 15 s y 8 MiB|WebM o MP4 sin audio',1),('Subida privada','Metadatos y archivo|del titular',3),('Verificación','Tamaño, SHA-256|y revisión vigente',0)]),
 ('B   /   CALIDAD Y DECISIÓN',[
 ('Muestreo','Desde 33 ms por paso|hasta 100 cuadros',1),('Calidad mínima','5 cuadros, manos ≥ 70 %|y encuadre ≥ 70 %',0),('Revisión LSB','Otra cuenta decide|sobre la glosa',2),('Congelación','Aprobadas con permiso|de entrenamiento',3)]),
 ('C   /   GOBIERNO Y RETIRO',[
 ('Panel','Cobertura, participantes|y etiquetas de variante',1),('Corrección','Cambiar la etiqueta|o eliminar la toma',2),('Retiro automático','Purgar JSON y variantes|de versiones afectadas',4),('Copias externas','El responsable retira|descargas anteriores',4)])],
 'Ver anexo Z. Aprobar la glosa requiere otra cuenta y no concede permiso para entrenar.')

begin(6,'Qué demuestran las pruebas del panel','Ejemplo sintético de QA. Los datos se retiraron al terminar. Este ensayo verifica la lógica del producto.')
txt(47,197,'A   /   48 TOMAS   ·   10 CÓDIGOS DE PERSONA   ·   6 GLOSAS   ·   3 DEPARTAMENTOS',16,muted,True)
x=48
for n,c,label in [(35,0,'35 · Entrenamiento'),(4,2,'4'),(9,1,'9 · Prueba')]:
 w=n*23;box(x,221,w-4,52,colors[c],r=6);mid(x+w/2-2,254,label,17,'white',True);x+=w
txt(48,307,'La franja naranja reserva cuatro tomas para validación. Ningún participante cambia de grupo.',18,muted)
lane(348,'B   /   EVALUACIÓN LOCAL   ·   MISMAS NUEVE TOMAS DE PRUEBA',[
 ('Entrada','T cuadros × 138 valores|por toma',1),('Media temporal','Un vector de 138|sin trayectoria',0),('Clasificadores','Centroide y vecino|más cercano',3),('Resultados','Exactitud y F1 macro|con las seis glosas',2)])
txt(48,547,'C   /   MEDICIÓN SINTÉTICA   ·   PORCENTAJE',16,muted,True)
for j,(label,vals) in enumerate([('Centroide',[66.7,71.7]),('Vecino más cercano',[33.3,33.3])]):
 yy=609+j*57;txt(49,yy,label,17,ink,True)
 for k,x in enumerate([304,753]):
  if not j:txt(x,573,['Exactitud','F1 macro'][k],15,muted,True)
  box(x,yy-17,298,18,'#e3eaf0',r=5);box(x,yy-17,2.98*vals[k],18,colors[k],r=5)
  txt(x+310,yy,str(vals[k]).replace('.',',')+' %',17,ink,True)
finish('06-evaluacion','¿Qué glosas confunde el modelo v4 con participantes reales que nunca vio?')


triplet(0,'A-incremental','De una toma revisada al modelo candidato',
 'El panel compara ejemplos de laboratorio. Un candidato registrado sigue separado de la PWA de atención.',[
 ('A   /   PREPARAR   ·   ESTUDIO PRIVADO',[
 ('Vídeo consentido','Marcas de tiempo|hasta 100 cuadros',1),('Evaluación','Calidad, revisión|y permiso de uso',0),('Versión v2','Hasta 10 000 tomas|sin duplicar matrices',3),('Lectura privada','32 tomas por solicitud|comprobar cada lote',1)]),
 ('B   /   COMPARAR   ·   NAVEGADOR',[
 ('Por participante','Separar entrenamiento,|validación y prueba',0),('Por toma','138 medias y cambio|entre dos mitades',3),('Por clase','Centroide, temporal|y vecino si es viable',1),('Por versión','Exactitud y F1 macro|sin cambiar el ONNX',0)]),
 ('C   /   ENTRENAR EN QA   ·   PUBLICACIÓN PENDIENTE',[
 ('PyTorch en CPU','Tareas por versión|de datos autorizados',2),('Historial','Pesos ONNX, hash|y mapa de clases',3),('Comparar','Mismas tomas|cambio por seña',1),('Aprobación','Revisión lingüística|y plan de reversión',2)])],
 '¿Se conservan las señas anteriores al añadir nuevas personas, regiones y clases?')

triplet(-1,'B-aprendizaje','Cómo detectar una pérdida de aciertos',
 'Prueba controlada con 580 tomas artificiales. Los ejemplos de prueba se reservan para otra evaluación.',[
 ('A   /   COMPROBAR DOS VERSIONES',[
 ('Base anterior','120 de entrenamiento|20 de validación',1),('Datos nuevos','360 tomas añadidas|al entrenamiento',3),('Identidades','Misma glosa y grupo|por toma anterior',0),('Grupo de prueba','80 tomas excluidas|de la decisión',2)]),
 ('B   /   ACTUALIZAR CENTROIDES EN MEMORIA',[
 ('Reloj de la toma','Dos mitades según|el tiempo del vídeo',1),('Vector temporal','138 medias y otras|138 diferencias',3),('Mezclar por clase','Ponderar por cantidad|de tomas de cada lote',0),('Validar','Mismas 20 tomas|en ambos cálculos',1)]),
 ('C   /   DECIDIR QUÉ REVISAR PRIMERO',[
 ('Clase A','10 de 10 → 0 de 10|baja provocada',2),('Confusión','El modelo predice B|en lugar de A',2),('Revisión humana','Revisar etiquetas|y diversidad',3),('Atención','El ONNX v4 sigue|sin cambios',0)])],
 '¿Qué cambió en el nuevo lote y qué personas faltan para validar la corrección?')

triplet(-2,'C-entrenador','Del panel al archivo ONNX',
 'La cuenta revisora usa el panel y un proceso Python independiente. Supabase conserva la cola y los resultados.',[
 ('A   /   SOLICITAR   ·   PANEL Y SUPABASE QA',[
 ('Versión v2','Glosas en tres grupos|sin cruzar personas',0),('Red neuronal','Elegir pesos y épocas|y poner en cola',1),('Trabajo privado','Un activo por cuenta|revisión consecutiva',3),('Tomar trabajo','Proceso Python|con la misma cuenta',2)]),
 ('B   /   ENTRENAR   ·   PYTORCH EN CPU',[
 ('Lectura por lotes','32 tomas por página|revisar permisos',1),('Preparación','30 × 138 por toma|usar el reloj disponible',0),('Optimización','AdamW y pérdida|de entropía cruzada',3),('Validación','Conservar los pesos|de menor pérdida',2)]),
 ('C   /   VERIFICAR Y CONSERVAR   ·   SIN PUBLICAR EN ATENCIÓN',[
 ('Grupo de prueba','Exactitud y F1 macro|por revisión',0),('ONNX Runtime','Misma predicción|error máximo ≤ 0,001',3),('Supabase','Métricas y SHA-256|modelo privado',1),('Panel','Historial, gráfico|ONNX y archivo JSON',0)])],
 'Retirar los datos purga la revisión y sus derivadas. Rastrear las descargas previas.')

triplet(-3,'D-red-temporal','Qué aprende la red temporal',
 'Cada ventana representa una seña aislada. Las dimensiones omiten el eje de lote. Ejemplo de tres clases.',[
 ('A   /   ENTRADA   ·   EL PREPROCESAMIENTO EXTERNO AJUSTA LA DURACIÓN',[
 ('T × 138','Coordenadas y ángulos|de 5 a 100 cuadros',0),('30 × 138','Interpolación lineal|a 30 instantes',1),('Normalización','Media y escala solo|del entrenamiento',3),('30 × 16','Proyección por cuadro|y activación ReLU',0)]),
 ('B   /   MOVIMIENTO   ·   LA CONVOLUCIÓN USA EL ORDEN DE LOS CUADROS',[
 ('16 × 30','Intercambiar tiempo|y canales',1),('16 × 30','Conv1d de ancho 3|y activación ReLU',3),('16 × 6','Media de cada bloque|de 5 posiciones',0),('96 → 3','Aplanar y puntuar|cada clase',2)]),
 ('C   /   ENSAYO SINTÉTICO   ·   10 CÓDIGOS DE PARTICIPANTE SIN CRUCES',[
 ('18 para aprender','6 personas simuladas|20 épocas',1),('6 para validar','2 personas simuladas|mejor época 19',0),('6 para evaluar','2 personas simuladas|6 aciertos de 6',2),('Archivo de QA','16 059 bytes|3 etiquetas artificiales',3)])],
 'El ensayo comprueba la integración. La calidad de LSB requiere signantes reales y revisión lingüística.')

triplet(-4,'E-pesos','Cómo se reutilizan los pesos de una revisión',
 'El panel registra la revisión de origen. Python entrena con las tomas anteriores y las nuevas en CPU.',[
 ('A   /   ELEGIR UNA BASE   ·   PANEL Y SUPABASE',[
 ('Dataset v2','40 tomas de QA|30 previas + 10 nuevas',0),('Pesos iniciales','r1 sobre dataset v1|misma cuenta y modo',1),('Compatibilidad','Glosa, grupo, revisión|y persona sin cambios',3),('Integridad','Validar SHA-256|y forma de 8 tensores',1)]),
 ('B   /   CONSTRUIR LA RED   ·   EJEMPLO CON UNA CUARTA SEÑA',[
 ('Normalización','Conservar la media|y escala de r1',0),('Capas comunes','Proyección 138 → 16|convolución 16 → 16',1),('Salida 96 → 4','Copiar filas A, B y C|por nombre de glosa',3),('Nueva fila D','Inicializar pesos|y sesgo con semilla',2)]),
 ('C   /   AJUSTAR Y REGISTRAR   ·   SIN MEZCLAR PARTICIPANTES ENTRE GRUPOS',[
 ('24 para aprender','18 anteriores y 6 de D|AdamW reiniciado',1),('Tasas de ajuste','0,001 capas comunes|0,005 clasificador',3),('8 para validar','Conservar la época|de menor pérdida',0),('Guardar r2','ONNX y métricas|revisión y hash de r1',1)])],
 'La memoria fija o adaptativa conserva el mismo presupuesto total. Ver anexos G a J.')

triplet(-5,'F-regresiones','Cómo saber si se olvidó una seña',
 'Ejemplo sintético de la prueba de regresión. El total de aciertos puede ocultar una caída por clase.',[
 ('A   /   EVALUAR   ·   MISMAS TOMAS DE PRUEBA PARA AMBAS REVISIONES',[
 ('Separar clases','Señas conocidas A y B|seña nueva C aparte',1),('Modelo base','4 tomas conocidas|predice A o B',0),('Nuevo modelo','Las mismas 4 tomas|predice A, B o C',3),('Si predice C','Cuenta como error|en una toma A o B',2)]),
 ('B   /   COMPARAR   ·   EJEMPLO DE UNA CAÍDA COMPENSADA',[
 ('Seña A','2 de 2 → 1 de 2|pierde un acierto',4),('Seña B','1 de 2 → 2 de 2|gana un acierto',0),('Exactitud','3 de 4 → 3 de 4|cambio de 0 puntos',1),('Alerta por A','La mejora en B|no cancela la alerta',4)]),
 ('C   /   REVISAR   ·   DECISIÓN HUMANA',[
 ('Otras alertas','Caída de exactitud|o de F1 macro',4),('Clase nueva C','1 de 1 por separado|sin referencia previa',3),('Revisión','Verificar etiquetas|y diversidad de tomas',2),('Atención','El clasificador v4|sigue activo',0)])],
 'Una alerta pide revisión. Para decidir una publicación hacen falta datos externos y validación en LSB.')

triplet(-6,'G-memoria','Qué ejemplos vuelven a entrenar la red',
 'Memoria fija con ocho señas conocidas y dos nuevas. El límite solo afecta a las tomas anteriores.',[
 ('A   /   LEER METADATOS ANTES DE DESCARGAR SECUENCIAS',[
 ('Revisión inicial','1 600 de entrenamiento|8 señas × 200 tomas',0),('Nueva versión','240 tomas adicionales|de las 10 señas',1),('Control','Separar personas|sin cambiar de grupo',3),('Reservar','100 de validación|100 de prueba',2)]),
 ('B   /   MEMORIA   ·   RECONSTRUIR LA SELECCIÓN POR SEÑA',[
 ('Ordenar','Priorizar personas|menos representadas',0),('Desempatar','Región menos usada|y luego huella de toma',1),('Límite de 16','Conservar 128 de 1 600|ejemplos anteriores',3),('Agregar lo nuevo','128 + 240 = 368|tomas por época',0)]),
 ('C   /   AJUSTAR Y EVALUAR   ·   MANTENER LOS MISMOS CONTROLES',[
 ('Lectura selectiva','368 + 100 + 100|hasta 32 por página',1),('PyTorch','Reutilizar los pesos|144 pasos en 12 épocas',0),('Comparar','Revisar aciertos de|las 8 señas previas',3),('Auditar','Registrar la política,|el límite y la huella',2)])],
 'La diversidad de participantes y regiones no garantiza cubrir todas las variantes de movimiento.')

import json
stats=json.loads((out.parent/'replay-benchmark.json').read_text(encoding='utf8'))['medians']
begin(-7,'Costo de procesar la misma actualización',
 'Medianas de tres ejecuciones por método en CPU. Datos sintéticos y 12 épocas. Menor es mejor.')
for i,(key,label,unit) in enumerate([
 ('elapsed_ms','Tiempo transcurrido','ms'),('total_cpu_ms','Tiempo de CPU','ms'),
 ('peak_rss_mib','Pico de memoria del proceso','MiB'),('train_tensor_bytes','Tensor de entrenamiento','MiB')]):
 x,y=46+566*(i%2),170+272*(i//2)
 box(x,y,542,252,'white','#d4e3e7')
 txt(x+18,y+35,label,21,ink,True)
 top=max(row[key] for row in stats.values())
 for j,(mode,name) in enumerate([('scratch','Desde cero'),('full','Todos + pesos'),('memory','Memoria + pesos')]):
  value=stats[mode][key]
  py=y+76+j*47
  txt(x+18,py,name,16,muted)
  box(x+169,py-15,246*value/top,18,colors[[1,3,0][j]],r=4)
  val=value/(1048576 if key=='train_tensor_bytes' else 1)
  txt(x+524,py,f'{val:.1f} {unit}'.replace('.',','),15,ink,True,'end')
 change=100*(stats['memory'][key]/stats['scratch'][key]-1)
 txt(x+18,y+229,f'Memoria frente a empezar de cero   {change:+.1f} %'.replace('.',','),16,colors[0],True)
finish('H-recursos','Incluye generación local, ajuste, prueba y ONNX. Excluye red, inicio y creación del modelo base.')

triplet(-8,'I-activo','Qué tomas conviene revisar y recordar',
 'El diagnóstico usa validación. Las tomas de prueba quedan fuera de la selección y del reparto de memoria.',[
 ('A   /   DIAGNÓSTICO   ·   TRABAJADOR DE PYTORCH',[
 ('Mejor época','Menor pérdida en|validación',1),('Error por seña','Fallos entre tomas|de esa clase',4),('Duda media','Uno menos el margen|entre las dos primeras',3),('Prioridad','65 % error|35 % duda',0)]),
 ('B   /   PANEL   ·   LA PERSONA REVISORA DECIDE',[
 ('Plan en JSON','Señas prioritarias|y confusión habitual',0),('Tomas pendientes','Personas del grupo|de entrenamiento',1),('Filtrar y ordenar','Permiso, calidad y|propuesta inequívoca',3),('Revisar el vídeo','Decidir la etiqueta|y congelar versión',2)]),
 ('C   /   SIGUIENTE REVISIÓN   ·   EJEMPLO SINTÉTICO EN SUPABASE QA',[
 ('Memoria fija','A · 2    B · 2    C · 2|6 tomas anteriores',1),('Reparto adaptativo','A · 3    B · 1    C · 2|A se confunde con B',3),('Sumar nuevas','6 anteriores + 6 de D|12 tomas por época',0),('Comparar','Misma prueba final|alerta por cada caída',2)])],
 'La prioridad describe un grupo. No representa una predicción individual ni aprueba una etiqueta.')

study=json.loads((out.parent/'active-benchmark.json').read_text(encoding='utf8'))
begin(-9,'Qué cambió con el mismo presupuesto',
 'Seis ensayos sintéticos por método. Cada actualización usa 48 tomas anteriores y 24 nuevas durante 12 épocas.')
box(45,172,1110,285,'white','#d4e3e7')
for x,s in [(69,'Selección y memoria'),(480,'Aciertos'),(680,'Exactitud'),(850,'F1 macro'),(1005,'Con alerta¹')]:
 txt(x,208,s,17,muted,True)
for i,(mode,label) in enumerate([('random_fixed','Azar · fija'),('priority_fixed','Prioridad · fija'),
                                ('random_adaptive','Azar · adaptativa'),('priority_adaptive','Prioridad · adaptativa')]):
 row=study['summary'][mode]
 y=255+54*i
 if i==3:box(56,y-33,1088,48,tints[0],r=8)
 color=colors[0] if i==3 else ink
 for x,s in [(69,label),(480,f"{row['hits']} / 1 080"),(680,f"{row['accuracy']*100:.2f} %"),
             (850,f"{row['macro_f1']:.4f}"),(1005,f"{row['regressions']} de 6")]:
  txt(x,y,s.replace('.',','),19,color,i==3)
txt(48,494,'Diferencia de aciertos por ensayo al combinar prioridades y memoria adaptativa frente a azar y memoria fija',18,ink,True)
line(70,602,1120,602)
for i,trial in enumerate(study['trials']):
 results=trial['results']
 diff=results['priority_adaptive']['hits']-results['random_fixed']['hits']
 x=153+176*i
 c=colors[0] if diff>0 else colors[4] if diff<0 else muted
 box(x-38,602-max(0,diff)*8,76,max(2,abs(diff)*8),c,r=3)
 mid(x,592-max(diff,0)*8,f"{diff:+d}" if diff else '0',18,c,True)
 mid(x,666,f"Ensayo {i+1}",16,muted)
txt(48,708,'¹ Una sola caída por seña ya activa la alerta. Los resultados sintéticos no estiman la calidad de LSB real.',17,muted)
finish('J-comparacion','La combinación ganó en dos ensayos, empató en tres y perdió en uno. Revisar antes de publicar.')

triplet(-10,'K-destilacion','Cómo comparar cinco modelos locales',
 'El laboratorio usa una exportación autorizada. Atención mantiene su Transformer y su catálogo de señas.',[
 ('A   /   ENTRENAMIENTO   ·   SEPARAR A LAS PERSONAS ANTES DEL AJUSTE',[
 ('Dataset v2','30 pasos × 138 valores|por toma',1),('Maestro','64 canales|2 convoluciones',3),('Probabilidades','Temperatura 3|solo entrenamiento',2),('Destilado','16 canales · 1 capa|40 % etiqueta + 60 % KL',0)]),
 ('B   /   CONTROL   ·   MISMO INICIO Y MISMOS LOTES EN LOS DOS COMPACTOS',[
 ('Compacto directo','16 canales · 1 capa|solo etiquetas',1),('Validación','Mínima pérdida|para cada red',0),('Dos copias INT8','Calibrar por clase|solo entrenamiento',3),('Paquete local','3 FP32 + 2 INT8|manifiesto y huellas',2)]),
 ('C   /   PESTAÑA RENDIMIENTO   ·   LAS TOMAS DE PRUEBA SE RESERVAN PARA EL FINAL',[
 ('Versión vigente','Comparar particiones|y verificar archivos',1),('Worker local','WASM en un hilo|una sesión a la vez',0),('Medir','Aciertos por clase|F1, P50 y P95',2),('Revisar','Verificar vigencia|descargar informe',4)])],
 'Un archivo más pequeño puede tardar más en ejecutarse. Medir antes de elegir el candidato.')

bench=json.loads((out.parent/'distillation.json').read_text(encoding='utf8'))['summary']
begin(-11,'Qué se gana al reducir la red',
 'Seis datasets sintéticos para calidad. Seis procesos por modelo en Chromium para rendimiento con la semilla 126.')
box(45,172,1110,356,'white','#d4e3e7')
for x,s in [(69,'Modelo'),(322,'Aciertos'),(474,'KiB'),(585,'P50 · µs'),(720,'P95 · µs'),(864,'CPU · ms'),(1006,'RAM · MiB')]:
 txt(x,210,s,17,muted,True)
for i,(name,label) in enumerate([('teacher','Maestro FP32'),('control','Compacto FP32'),
                       ('control-int8','Compacto INT8'),('student','Destilado FP32'),('int8','Destilado INT8')]):
 row=bench[name]
 y=261+56*i
 if i==1:box(56,y-33,1088,48,tints[0],r=8)
 for x,s in [(69,label),(322,f"{row['hits']} / 1080"),(474,f"{row['bytes']/1024:.1f}"),
             (585,f"{row['p50_us']:.1f}"),(720,f"{row['p95_us']:.1f}"),(864,f"{row['cpu_ms']:.0f}"),
             (1006,f"{row['rss_peak_kib']/1024:.1f}")]:
  txt(x,y,s.replace('.',','),19,colors[0] if i==1 else ink,i==1)
txt(47,568,'P50 y P95 resumen tiempos por llamada en series de 32. CPU cubre el ensayo completo con arranque.',18)
txt(47,602,'RAM es el pico observado del proceso de renderizado, incluida la biblioteca WASM y sus buffers.',18)
box(46,638,1108,65,tints[2],r=12)
txt(66,678,'El compacto INT8 ahorra 5 027 bytes. La clase QA-1 pierde aciertos en tres de los seis conjuntos.',18,colors[2],True)
finish('L-medicion','El compacto FP32 merece una prueba con LSB real y teléfonos físicos. No se activó en atención.')

begin(-12,'Cómo elegir un modelo sin perder lo básico',
 'Los niveles fijan el vocabulario mínimo. El equipo solo influye al comparar opciones que cumplen el nivel.')
txt(46,191,'A   /   COBERTURA ACUMULATIVA   ·   SALIDAS DEL MODELO ACTUAL',16,muted,True)
tile(48,236,280,116,'1 · Básico','28 letras, 10 números,|4 fórmulas y espacio · 43'.split('|'),0)
tile(407,236,285,116,'2 · Presentación','Básico + 6 etiquetas|personales · 49'.split('|'),1)
tile(792,180,362,108,'3 · Profesiones',['Nivel 2 + 6 profesiones · 55'],3)
tile(792,302,362,108,'3 · Ciudades',['Nivel 2 + 3 ciudades · 52'],3)
line(333,293,402,293,end=True)
line(697,293,741,293)
line(741,233,741,356)
line(741,233,787,233,end=True)
line(741,356,787,356,end=True)
txt(49,390,'General reúne las dos secciones y las 58 etiquetas de v4.',19,ink,True)
lane(438,'B   /   SELECCIÓN EN LA CÁMARA   ·   ANTES DE CAPTURAR',[
 ('Elegir nivel','La persona decide|qué necesita',1),('Filtrar','LSB habilitado y|cobertura completa',0),
 ('Ordenar','Priorizar validación,|luego cobertura o peso',3),('Usar uno','Sin cambiar de modelo|durante una seña',2)])
box(47,612,1105,86,tints[0],r=12)
txt(68,646,'Hoy hay un solo archivo. Cambiar el nivel conserva las 58 salidas y no genera una nueva descarga.',18,colors[0],True)
txt(68,677,'Próxima prioridad para revisión lingüística y entrenamiento del básico ampliado · SÍ, NO y AYUDA.',17)
finish('M-niveles','V4 es experimental. La cobertura del catálogo no mide la exactitud de cada seña.')

triplet(-13,'N-atencion-lsb','¿Pudieron entenderse durante el trámite?',
 'Ejemplo de atención presencial en Bolivia. Cada dirección necesita una comprobación independiente.',[
 ('A   /   PERSONA SORDA → PERSONAL   ·   MENSAJE DE ENTRADA',[
 ('Pedir ayuda','La persona elige|cómo comunicarse',0),('Comprobar cobertura','AYUDA todavía falta|en la cámara v4',4),('Otra vía','Ofrecer escritura|o intérprete de LSB',1),('Confirmar','La persona verifica|el mensaje recibido',0)]),
 ('B   /   PERSONAL → PERSONA SORDA   ·   RESPUESTA',[
 ('Respuesta breve','Escribir o dictar|y revisar el texto',1),('Buscar la frase','Coincidencia completa|y revisión en LSB',3),('Sin clip validado','Mantener el texto|y ofrecer apoyo',2),('Verificar','¿Quedó claro el|siguiente paso?',0)]),
 ('C   /   LABORATORIO PRIVADO   ·   SEPARADO DE LA ATENCIÓN',[
 ('Priorizar','20 situaciones|5 términos esenciales',1),('Preparar una toma','Intención propuesta|sin activar la cámara',2),('Estudio autorizado','Consentimiento y|revisión de la glosa',3),('Evaluar','Comprensión con|personas usuarias',0)])],
 'Las atenciones no alimentan el entrenamiento. Referencia, etiqueta, clip y validación son datos distintos.')

triplet(-14,'O-turno','¿Qué sigue después de pedir un turno?',
 'La persona revisa su solicitud y decide si entendió la última respuesta del personal.',[
 ('A   /   PERSONA ATENDIDA   ·   SOLICITUD Y REVISIÓN',[
 ('Saludo','Hola, ¿qué necesitas?|Elegir una opción',0),('Escribir o usar señas','«Turno» aún falta|en la cámara v4',1),('Revisar','Corregir el mensaje|antes de confirmar',3),('Confirmar','Mostrar la solicitud|al personal',0)]),
 ('B   /   PERSONAL   ·   RESPUESTA',[
 ('Leer la solicitud','Verificar el trámite|y el apoyo disponible',1),('Explicar','Escribir o dictar|el siguiente paso',3),('Guardar','Si falla, conservar|el borrador y reintentar',2),('Devolver la pantalla','Texto grande y aviso|de cobertura LSB',0)]),
 ('C   /   PERSONA ATENDIDA   ·   ¿QUEDÓ CLARO EL SIGUIENTE PASO?',[
 ('Necesito apoyo','Pedir otra explicación|o un intérprete',2),('Volver al paso B','El personal prepara|una nueva respuesta',1),('Sí, entendí','Confirmar solo la|última respuesta',0),('Revisión final','Volver a leer o|confirmar el cierre',3)])],
 'La guía facilita la comunicación. El personal gestiona los turnos y el contacto con intérpretes.',split_last=2)

triplet(-15,'P-piloto','¿Qué falta para entrenar el piloto de turnos?',
 'El equipo prepara cuatro objetivos nuevos y comprueba la cobertura del básico antes de entrenar.',[
 ('A   /   CATÁLOGO Y ESTUDIO   ·   UNA TOMA CON CONSENTIMIENTO',[
 ('Objetivos','TURNO y AYUDA|SÍ y NO',0),('Situación','Elegir un trámite|para la grabación',1),('Estudio','Grabar con permiso|sin asignar la glosa',2),('Revisión','Control de calidad|y decisión lingüística',3)]),
 ('B   /   RED NEURONAL   ·   OBJETIVO «TURNO CON VOCABULARIO BÁSICO»',[
 ('Versión','Separar personas|entre los tres grupos',1),('Básico','42 glosas en los|tres grupos',0),('Cuatro objetivos','Tres grupos por glosa|y meta de tomas',2),('Cola del piloto','Bloquear si falta|cobertura',4)]),
 ('C   /   EVALUACIÓN DE LA REVISIÓN   ·   LA CÁMARA MANTIENE V4',[
 ('Pesos','Inicio desde cero|o base compatible',3),('Medir','Evaluar por glosa|y buscar regresiones',1),('Verificar salidas','Básico con espacio|y cuatro objetivos',2),('Revisión humana','Comprobar comprensión|con personas sordas',0)])],
 'Los ensayos parciales siguen disponibles. La cobertura por sí sola no autoriza cambiar el modelo.')

triplet(-16,'Q-intenciones','¿Cómo continúa una conversación en ventanilla?',
 'La guía interpreta el texto revisado con reglas locales. Las dos personas conservan el control del diálogo.',[
 ('A   /   PERSONA ATENDIDA   ·   PRIMER MENSAJE',[
 ('Expresar','Escritura o secuencia|de señas aisladas',0),('Revisar','Corregir antes|de confirmar',1),('Ejemplo confirmado','Hola, quiero|solicitar un turno.',3),('Buscar intención','Si no encaja, pedir|una aclaración',2)]),
 ('B   /   PERSONAL   ·   LA SUGERENCIA ES OPCIONAL',[
 ('Posible intención','Pedir un turno',0),('Elegir y editar','¿Para qué trámite|necesitas el turno?',1),('Enviar','Guardar la respuesta|y mostrarla en grande',3),('Esperar','La persona elige|si quiere responder',2)]),
 ('C   /   RESPONDER   ·   UN INTERCAMBIO ANTERIOR EN MEMORIA',[
 ('Nuevo mensaje','Renovar mi documento.|Revisar y confirmar',0),('Contexto','Turno + pregunta|sobre el trámite',1),('Nueva sugerencia','¿Qué documento quieres|renovar con ese turno?',3),('Revisar de nuevo','Volver al paso B|o pedir apoyo',2)])],
 'Escribir «sí» nunca cierra el trámite. La comprensión se confirma con el botón de la última respuesta.')

triplet(-17,'R-dialogos','¿Cuándo ayuda la pregunta anterior?',
 'Ensayo con mensajes sintéticos en español. El tema anterior se indica a mano. La cámara conserva v4.',[
 ('A   /   ENTRADA EN EL LABORATORIO   ·   DATOS SINTÉTICOS',[
 ('Mensaje confirmado','Ejemplo en español|«Documento»',0),('Tema explícito','Turno o requisitos|según la pregunta',1),('Codificación','Hasta 11 palabras|y el tema al final',3),('Red recurrente','16 valores de estado|y 8 intenciones',2)]),
 ('B   /   ACTUALIZACIÓN INCREMENTAL   ·   R1 → R2',[
 ('Base','Seis intenciones|con pesos reutilizados',1),('Memoria','48 ejemplos previos|y 36 nuevos',0),('Validación','Puntuación ≥ 0,95|y margen ≥ 0,20',3),('Decisión','Sugerir una intención|o pedir aclaración',2)]),
 ('C   /   EVALUACIÓN   ·   AMBOS MENSAJES DEBEN ACERTARSE',[
 ('Mismas 27 charlas','18 completas en r1|22 completas en r2',0),('Temas conocidos','15 de 18 con tema|0 de 18 sin tema',1),('Rechazo correcto','Bajó de 11 a 10|sobre 12 desafíos',4),('Cambio de tema','4 errores en 10 casos|Solo para laboratorio',4)])],
 'Las conversaciones son plantillas. Las métricas no miden comprensión de LSB ni precisión en ventanilla.')

triplet(-18,'S-contexto','¿Cuándo conservar el tema anterior?',
 'Diálogos R3 en el laboratorio. La pregunta anterior se elige a mano. El mensaje se procesa en el navegador.',[
 ('A   /   TRES RESPUESTAS A LA MISMA PREGUNTA',[
 ('Pregunta de turno','¿Para qué necesitas|el turno?',1),('«Documento»','El tema distingue|turno de requisitos',0),('«Costo»','La solicitud tiene|sentido por sí sola',3),('«Turno o ayuda»','Hay dos opciones.|Pedir aclaración',2)]),
 ('B   /   DE LA FRASE A LA SUGERENCIA',[
 ('Vocabulario','Comprobar términos|y posibles sentidos',1),('Tema de entrada','Conservar el tema|o volver al inicio',0),('Red recurrente','8 intenciones|16 unidades',3),('Exigir acuerdo','Puntuación ≥ 0,95|y margen ≥ 0,20',2)]),
 ('C   /   RESERVA   ·   24 MENSAJES SINTÉTICOS SIN COINCIDENCIA EXACTA',[
 ('Cambios de tema','Aciertos de 8|1 en R2 y 2 en R3',1),('Continuaciones','4 de 8 aciertos|en ambas revisiones',0),('Casos ambiguos','8 de 8 aclarados|en ambas revisiones',3),('Límite de R3','Pidió aclaración en|10 de 16 casos claros',4)])],
 'Si la red y las reglas discrepan, se pide aclaración. Este ensayo en español no valida comprensión de LSB.')

triplet(-19,'T-aclaraciones','¿Qué aprende el modelo de una aclaración?',
 'Laboratorio de diálogos. Solo ejemplos sintéticos en español. El texto de atención queda fuera.',[
 ('A   /   REVISIÓN EN EL PANEL   ·   7 CASOS AGRUPADOS POR FRASE Y PREGUNTA',[
 ('R3 pide aclarar','Catálogo cerrado|con frecuencias de QA',1),('Orden de revisión','Básico, trámites|y contexto',0),('Revisar etiqueta','Aprobar, excluir|o reabrir cada caso',2),('Exportar el lote','6 aprobados en QA|1 ambiguo excluido',3)]),
 ('B   /   ENTRENAMIENTO LOCAL   ·   SIN PUBLICACIÓN AUTOMÁTICA',[
 ('Validar el origen','Versión, huella de R3|e identificadores',1),('Separar las pruebas','Evitar duplicados|y proteger la reserva',2),('Reutilizar R3','180 ejemplos previos|y 6 incorporaciones',0),('Candidata R4','8 intenciones|Solo laboratorio',3)]),
 ('C   /   EVALUACIÓN   ·   LA RESERVA ES UN SUBCONJUNTO DE LOS 168 CASOS ANTERIORES',[
 ('Nuevas frases','De 0 a 7 aciertos|en 12 casos claros',0),('Ambigüedad','6 de 6 aclaraciones|en ambas versiones',3),('Casos anteriores','150 de 168 correctos|en ambas versiones',1),('Reserva sin mejora','6 de 16 claros|8 de 8 ambiguos',4)])],
 'Las pruebas simulan la revisión. Falta validación con personas sordas y especialistas de LSB.')

triplet(-20,'U-refuerzo','¿Qué seña necesita otra grabación?',
 'LSB visual · El laboratorio usa validación. La cámara de atención no envía vídeo ni predicciones al estudio.',[
 ('A   /   DETECTAR QUÉ REFORZAR   ·   DOS FUENTES DE EVIDENCIA',[
 ('Versiones revisadas','Separar personas|por partición',1),('Validación','Errores locales|o dudas de la red',0),('Orden de trabajo','Primero las glosas|del nivel básico',3),('Elegir situación','Solo vínculos de|entrenamiento',2)]),
 ('B   /   ESTUDIO   ·   LA PERSONA DECIDE SI PARTICIPA',[
 ('Revisar la fuente','Versión vigente|y revisión compatible',1),('Consentimiento','Código de persona|y permiso registrado',2),('Grabar sin audio','Vista previa antes|de guardar',0),('Revisión humana','Control de calidad|y asignación de glosa',3)]),
 ('C   /   NUEVA VERSIÓN   ·   PASOS POSTERIORES A LA APROBACIÓN',[
 ('Dataset acumulado','Conservar la base|y sumar aprobaciones',1),('Medir cambios','Comparar las mismas|tomas de validación',0),('Avisar si hay caída','Incluso si el total|de aciertos se iguala',4),('Decisión humana','Sin publicación|automática',2)])],
 'QA aislada con vectores y vídeo sintéticos. Las 42 glosas básicas se cuentan aparte del control de espacio.')

triplet(-21,'V-banco','¿La nueva versión conserva lo básico?',
 'Banco LSB · Dos modelos ONNX y las mismas tomas de prueba. Sin cámara ni entrenamiento en el navegador.',[
 ('A   /   FIJAR LA RESERVA   ·   DATASET VIGENTE CON PERMISO DE USO',[
 ('Separar personas','Solo tomas de prueba|sin duplicados',1),('Preparar entrada','30 fotogramas|138 valores por paso',0),('Fijar huella','Orden, metadatos|y vectores de entrada',3),('Guardar manifiesto','Versión y SHA-256|sin vídeos ni códigos',2)]),
 ('B   /   COMPARAR   ·   EL MISMO BANCO PARA AMBAS REVISIONES',[
 ('Verificar origen','Revisar cada modelo|y sus antecesores',1),('Evitar cruces','Excluir filtraciones|de personas o tomas',4),('Ejecutar ONNX','Un hilo de WASM|un modelo por vez',0),('Comparar por toma','Cruzar por glosa|y verificar vigencia',3)]),
 ('C   /   CASO SINTÉTICO   ·   132 TOMAS DE 3 PARTICIPANTES FICTICIOS',[
 ('Resultado total','126 → 131 aciertos|sobre 132 tomas',1),('Vocabulario nuevo','6 aciertos añadidos|en dos glosas nuevas',0),('Glosas comunes','126 → 125 aciertos|se perdió un HOLA',4),('Revisión humana','Nivel, departamento,|persona y seña',2)])],
 'El promedio subió pero se perdió un acierto básico. Esta prueba técnica no mide precisión real en LSB.')


triplet(-22,'W-registro','¿Cuándo promover o revertir un modelo?',
 'Laboratorio LSB · El registro fija una referencia de comparación por cuenta y banco en Supabase QA.',[
 ('A   /   MEDIR   ·   MISMAS TOMAS Y DISTINTOS PROCESOS DE EVALUACIÓN',[
 ('Fijar banco','Versión y SHA-256|sin mezclar cohortes',1),('Aislar modelos','Un worker por ONNX|un hilo WASM',0),('Medir latencia','5 de calentamiento|p95 ≤ 33 ms',3),('Medir memoria','WASM y búferes|hasta 64 MiB',2)]),
 ('B   /   DECIDIR   ·   SOLO PASA SI CUMPLE TODOS LOS CRITERIOS',[
 ('Proteger lo básico','42 glosas presentes|cero aciertos perdidos',1),('Ampliar cobertura','Más glosas y aciertos|sin bajar la media',0),('Exigir evidencia','≥ 3 personas y 80 %|por glosa candidata',3),('Bloquear pérdidas','Si falla un HOLA|se mantiene la base',4)]),
 ('C   /   CONFIRMAR   ·   EJEMPLO SINTÉTICO DE 132 TOMAS',[
 ('Revisar la mejora','r5 → r7|126 → 132 aciertos',1),('Verificar vigencia','Cuenta, banco, origen|y pesos del modelo',0),('Promover en QA','r7 queda como base|en tu cuenta de QA',2),('Volver a r5','Verificar destino|y pausar la prueba',3)])],
 'La promoción requiere confirmación humana. Atención y la cámara siguen con su configuración actual.')


triplet(-23,'X-distribucion','Distribución gradual por nivel y equipo',
 'Solo el laboratorio de QA. La cuenta conserva el mismo banco y cada navegador tiene su propio presupuesto.',[
 ('A   /   SUPABASE   ·   UNA REFERENCIA POR CUENTA Y VERSIÓN DEL BANCO',[
 ('Verificar permisos','Personal activo|con revisión',1),('Guardar el cambio','Bloqueo y control|de versión esperada',3),('Elegir la etapa','10 % → 50 % → 100 %|confirmación manual',0),('Detener la prueba','Pausar o revertir|sin publicar pesos',4)]),
 ('B   /   NAVEGADOR   ·   ANTES DE DESCARGAR UN ONNX',[
 ('Comprobar grupo','Número local de 0 a 99|menor que la etapa',1),('Exigir 42 básicas','Si falta alguna|se bloquea la prueba',4),('Ajustar el nivel','Usar la rama común|si falta vocabulario',2),('Aplicar presupuesto','Tamaño, memoria|y p95 del informe',0)]),
 ('C   /   PRUEBA SOLICITADA   ·   UN SOLO MODELO, SIN CÁMARA',[
 ('Revalidar etapa','Banco, cuenta, origen|y revisión vigentes',1),('Verificar pesos','SHA-256 del ONNX|antes de inferir',3),('Medir en el equipo','Worker de un hilo|p95 y memoria',0),('Mostrar resultado','Nivel completo|o motivo de bloqueo',2)])],
 'Los porcentajes son aproximados. Bajar de nivel no reduce los bytes de un mismo archivo ONNX.')

begin(-24,'Recorrido de las personas en SignaLink',
 'La atención y el estudio tienen finalidades separadas. El consentimiento de grabación se pide en el estudio.')
def journey(y,label,cards):
 txt(45,y,label,15,muted,True)
 for i,(title,one,two,color) in enumerate(cards):
  x=46+i*283
  box(x,y+13,252,84,tints[color],colors[color],10)
  mid(x+126,y+37,title,17,colors[color],True)
  mid(x+126,y+60,one,15)
  mid(x+126,y+80,two,15)
  if i:line(x-27,y+55,x-4,y+55,end=True)
journey(178,'01   /   PERSONA ATENDIDA Y PERSONAL ACTIVO   ·   ATENCIÓN',[
 ('Elegir canal','Texto, señas o apoyo','sin cuenta ciudadana',1),('Revisar juntos','Corregir el borrador','o pedir aclaración',2),
 ('Confirmar','Guardar el mensaje','y responder',0),('Cerrar el caso','Añadir observaciones','y consultar Historial',3)])
journey(313,'02   /   ADMINISTRACIÓN DEL LABORATORIO   ·   ACCESO ADICIONAL POR LISTA',[
 ('Comparar recursos','Distinguir LSB de','otros vocabularios',1),('Planificar','Señas, participantes','y repeticiones',0),
 ('Organizar lotes','Guardar el plan','sin grabaciones',3),('Comprobar acceso','Sin membresía termina','aquí el recorrido',2)])
journey(448,'03   /   MIEMBRO DEL ESTUDIO   ·   CON PERMISO DE GRABACIÓN',[
 ('Preparar','Seña, códigos, región,','lote y autorización',1),('Grabar sin audio','Revisar el vídeo','y guardar en QA',0),
 ('Comprobar calidad','Manos, encuadre','y fotogramas',2),('Resolver','Repetir o solicitar','permiso de revisión',4)])
journey(583,'04   /   OTRA CUENTA REVISA   ·   EL TITULAR CON PERMISO DE REVISIÓN GESTIONA SUS VERSIONES',[
 ('Tareas','Otra cuenta aprueba,','devuelve o rechaza',2),('Crear versión','Separar personas','entre particiones',3),
 ('Entrenar y evaluar','Conservar básicos','y comprobar pérdidas',1),('Ensayar en QA','Promover, ampliar,','pausar o revertir',0)])
finish('Y-recorridos','Las conversaciones de Atención no alimentan el entrenamiento. El laboratorio no sustituye al intérprete.')

triplet(-25,'Z-colaboracion','Quién puede aprobar una toma',
 'A conserva la grabación. B recibe una tarea privada. El permiso para entrenar se registra por separado.',[
 ('A   /   CUENTA DE CAPTURA   ·   ESTUDIO → CALIDAD O REVISIÓN → TAREAS',[
 ('Revisar el permiso','Grabación sin audio|y toma apta',1),('Identificar a B','Pedir su código|por un canal privado',1),('Compartir','Permiso obligatorio|y entrenamiento opcional',2),('Asignar tarea','Una pendiente por|evaluación vigente',0)]),
 ('B   /   OTRA CUENTA CON PERMISO DE REVISIÓN   ·   TAREAS → RECIBIDAS',[
 ('Abrir toma','Acceso privado|solo mientras esté activa',3),('Comprobar','Tamaño y SHA-256|Reproducir hasta el fin',1),('Evaluar la seña','Glosa o motivo|Observación opcional',2),('Confirmar','Aprobar, pedir otra toma|o rechazar y cerrar',0)]),
 ('A   /   ENVIADAS   ·   QUÉ HACER SEGÚN LA DECISIÓN Y LOS PERMISOS',[
 ('Repetir o rechazar','Excluir la toma|Revisar el motivo',4),('Solo revisión','Glosa aprobada|sin entrenamiento',2),('Uso autorizado','Con permiso adicional|puede integrar la versión',0),('Retirar permiso','Cerrar el acceso|y retirar versiones',4)])],
 'El retiro impide nuevas lecturas del revisor. Hay que gestionar aparte las copias ya descargadas.',split_last=-1)

triplet(-26,'AA-ventanilla','Una atención, dos personas y un canal acordado',
 'El personal conduce el trámite. El servidor de QA recibe solo datos sintéticos generados por Next.js.',[
 ('A   /   OFICINA PÚBLICA O PRIVADA   ·   EQUIPO COMPARTIDO BAJO SUPERVISIÓN',[
 ('Personal activo','Abrir atención|y elegir trámite',1),('Elegir canal','Detener cámara|y ocultar notas',0),('Persona atendida','Escribir, usar señas|o pedir intérprete',2),('Devolver pantalla','Borrar consulta local|y acordar cómo seguir',1)]),
 ('B   /   ATENCIÓN   ·   LA CÁMARA ES VOLUNTARIA Y LA PROPUESTA SE REVISA EN EL DISPOSITIVO',[
 ('Canal acordado','Texto, apoyo o|cámara con permiso',2),('Si hay señas','MediaPipe y ONNX|en el navegador',1),('Verificar juntos','Aclarar, corregir|y confirmar',0),('Personal','Guardar lo acordado|y explicar qué sigue',3)]),
 ('C   /   LABORATORIO   ·   CIRCUITO SEPARADO DE LA ATENCIÓN',[
 ('Revisor habilitado','Probar servidor|sin adjuntar datos',3),('Next.js','Comprobar permisos|y generar 30 × 138',1),('Servicio privado','ONNX en memoria|una ventana a la vez',2),('Panel de QA','Modelo, clases|y tiempos en CPU',0)])],
 'Si el servicio está ocupado, la atención sigue por su canal. La prueba no acredita precisión en LSB.')

triplet(-27,'AB-trazabilidad','De la grabación al ONNX y su retiro',
 'Dos cuentas locales y seis vídeos de prueba. La identidad de cada toma se verifica durante la exportación.',[
 ('A   /   CAPTURA   ·   FUENTE DE COLOR Y PUNTOS SIMULADOS',[
 ('Grabar','MediaRecorder|Vídeo sin audio',1),('Guardar','Toma privada|Tamaño y SHA-256',0),('Analizar','138 valores por cuadro|y tiempos en ms',2),('Asignar','Permisos distintos para|revisión y entrenamiento',3)]),
 ('B   /   REVISIÓN INDEPENDIENTE   ·   LA CUENTA DE CAPTURA GESTIONA EL DATASET',[
 ('Otra cuenta','Ver el vídeo entero|y aprobar la etiqueta',3),('Crear versión','Seis tomas aceptadas|en el dataset v1',1),('Separar personas','Dos tomas por grupo|sin cruzar códigos',2),('Comparar','Tres clasificadores|de referencia locales',0)]),
 ('C   /   CONTROL DE USO   ·   SIN PUBLICAR PESOS EN ATENCIÓN',[
 ('Verificar el piloto','Faltan señas básicas|El piloto se bloquea',4),('Ajustar en QA','Red auxiliar local|Dos clases de color',1),('Reabrir ONNX','Comprobar la huella|y las seis predicciones',2),('Retirar permiso','Sin versión ni pesos|Trabajo retirado',0)])],
 'El ensayo de distribución usa otras revisiones con 42 básicas. Ver anexos V, W y X.')

triplet(-28,'AC-institucion','De la institución a la ventanilla',
 'Una cuenta por persona. La sede recibe un aviso y el funcionario conserva la conversación.',[
 ('A   /   ADMINISTRACIÓN   ·   CAMBIOS CON CONTROL DE REVISIÓN',[
 ('Alta','Institución, sector|y sede principal',1),('Estructura','Sucursales, puestos|y dispositivos',0),('Personal','Cuenta habilitada|Rol y sucursal',2),('Configuración','Trámites y frases|Cámara y portal',3)]),
 ('B   /   ATENCIÓN   ·   UNA SOLICITUD ABIERTA POR TIPO Y CASO',[
 ('Ventanilla','Orientación o trámite|Revisar la respuesta',0),('Derivar','Elegir otra sede|Enviar aviso',1),('Supervisión','Coordinar ayuda|Confirmar resolución',3),('Cierre','Confirmar y finalizar|Historial propio',0)]),
 ('C   /   ACCESO A DATOS   ·   CONTROLES EN POSTGRESQL',[
 ('Identidad','Sesión y personal|activo',1),('Afiliación','Institución, rol|y sucursal',2),('Alcance','Casos propios, sede|o institución',0),('Consulta','Resumen por rol|CSV o auditoría',3)])],
 'Los mensajes y las notas siguen siendo privados. El laboratorio requiere autorización aparte.')

triplet(-29,'AD-interfaz','Interfaz institucional por funciones',
 'La PWA compone controles reutilizables. El servidor vuelve a comprobar los permisos en cada operación.',[
 ('A   /   NAVEGACIÓN   ·   ALCANCE SEGÚN ROL',[
 ('Sesión','Identidad de personal|y organización',1),('Menú','Grupos por función|Control de foco',0),('Ruta','Panel, solicitudes|o auditoría',2),('Vista','Cabecera, acciones|y estados',3)]),
 ('B   /   REPORTES   ·   SIN CONSULTAS AL ESCRIBIR',[
 ('Casos','Máximo de 500|en el ámbito del rol',0),('Índice local','Fecha de Bolivia|Texto normalizado',1),('useActivity','Filtros y métricas|en una pasada',3),('Informe','Resumen y CSV|sin notas ni mensajes',0)]),
 ('C   /   ADMINISTRACIÓN   ·   UNA EDICIÓN A LA VEZ',[
 ('Catálogo','Buscar, filtrar|y abrir el registro',1),('useCatalogEditor','Validar y confirmar|los cambios',2),('enterprise_qa','Rol y revisión|en PostgreSQL',0),('Respuesta','Confirmar o informar|del conflicto',3)])],
 'La medición local excluye la red y el renderizado. Validar el despliegue antes del piloto.')

triplet(-30,'AE-modulos','Cámara, entrenamiento y lecturas por pantalla',
 'Cada módulo separa la interacción, el estado y los recursos que debe liberar o verificar.',[
 ('A   /   ATENCIÓN   ·   LA CÁMARA REQUIERE PERMISO',[
 ('CameraPanel','Activar o escribir|Ajustar el nivel',0),('useCameraPreview','Reproducir vídeo|Confirmar el flujo',1),('useSignCapture','Manos y postura|Clasificador local',3),('Propuesta','Revisar el texto|Detener y liberar',0)]),
 ('B   /   LABORATORIO   ·   LA PESTAÑA CARGA LA VISTA BAJO DEMANDA',[
 ('TrainingPlan','Base, memoria|y épocas',0),('useTrainingJobs','Validar y enviar|Evitar doble clic',1),('Repositorio','Historial y bases|en paralelo',2),('Resultados','Revisar métricas|Verificar el ONNX',3)]),
 ('C   /   INSTITUCIÓN   ·   EL ROL SIEMPRE SE COMPRUEBA EN POSTGRESQL',[
 ('Ruta','Seleccionar alcance|de la lectura',1),('enterprise_qa','Sesión, rol|y sucursal',2),('Respuesta','Catálogo de atención|o solo contexto',0),('Menú','Pendientes del rol|sin conversaciones',3)])],
 'Los informes usan la consulta completa. La cámara y el entrenamiento no se activan por abrir el menú.')

triplet(-31,'AF-diseno','Sistema de diseño de la oficina',
 'Los módulos eligen datos y permisos. Los controles comparten interacción, presentación y accesibilidad.',[
 ('A   /   FORMULARIOS Y BÚSQUEDA',[
 ('Variables','Contraste, foco|y tamaño de control',1),('Field','Etiqueta, ayuda|y error asociados',0),('TextAreaField','Límite y contador|al escribir',2),('SearchField','Borrar el texto|y recuperar el foco',3)]),
 ('B   /   CONSULTA   ·   INICIO, SEGUIMIENTO, SUPERVISIÓN, REPORTES Y AUDITORÍA',[
 ('Ámbito','Solo filas visibles|para la cuenta',1),('Filtros','Texto, fechas|o responsable',0),('DataTable','Orden local|10 filas por página',2),('Contenedor','Tabla o fichas|según el espacio',3)]),
 ('C   /   VERIFICACIÓN   ·   COMPONENTES REALES CON DATOS SINTÉTICOS',[
 ('Escenarios','Lista y vacío|Fechas y formulario',0),('Chromium','320, 390, 768|y 1440 píxeles',1),('Controles','Teclado, foco|y desbordamiento',2),('Comparación','16 referencias|y revisión visual',3)])],
 'El orden y la página solo cambian la vista. El CSV conserva el conjunto filtrado y sus reglas de privacidad.')


triplet(-32,'AG-ventanilla','Dos personas comparten la ventanilla',
 'El personal controla el expediente. La vista ciudadana separa la consulta temporal de la respuesta guardada.',[
 ('A   /   CONSULTA EN EL MISMO DISPOSITIVO',[
 ('Personal','Iniciar atención|y elegir canal',1),('Ciudadano','Escribir, pedir apoyo|o elegir señas',0),('Revisión','Corregir o borrar|antes de continuar',2),('Personal','Borrar la consulta|y preparar respuesta',1)]),
 ('B   /   RESPUESTA   ·   SOLO CON ENVÍO CONFIRMADO EN LA MISMA SESIÓN',[
 ('Redacción','Revisar y enviar|al historial',1),('Mostrar','Ocultar notas|y detener cámara',3),('Texto ampliable','Visible aun si falla|el visor 3D',0),('Saludo opcional','Hola en V5|Pausa y velocidad',2)]),
 ('C   /   DEVOLUCIÓN AL PERSONAL',[
 ('Decisión local','Entendí, otra frase|o intérprete',0),('Devolver','Pantalla sin datos|hasta retomar',3),('Personal','Aclarar o coordinar|el apoyo solicitado',1),('Cierre','Confirmar el cierre|y cambiar de sesión',2)])],
 'La vista es supervisada. El saludo requiere revisión en LSB y la coordinación de apoyo es humana.')

triplet(-33,'AH-saludo','Cómo se anima el saludo de ventanilla',
 'El visor prepara una copia de HOLA en memoria. El modelo V5.32 conserva sus 43 articulaciones y 42 clips.',[
 ('A   /   SELECCIÓN Y ACCESIBILIDAD',[
 ('Respuesta','Solo la expresión|Hola del catálogo',1),('Acción explícita','Abrir el saludo|con el visor V5',0),('Visor disponible','Texto si falla|la carga 3D',2),('Movimiento','Pausa inicial con|movimiento reducido',3)]),
 ('B   /   CINEMÁTICA INVERSA   ·   UN CÁLCULO POR CLAVE AL PREPARAR EL CLIP',[
 ('Postura base','Torso, clavículas|y cuello',0),('Objetivo','Trayectoria de|muñeca izquierda',1),('Brazo y antebrazo','Resolver el codo|sin estirar huesos',2),('Palma','Conservar orientación|y pistas de dedos',3)]),
 ('C   /   EXPRESIÓN Y CONTROL',[
 ('Rostro','Párpados, cejas|y mejillas',1),('Retorno','350 ms de bajada|en 2 s de saludo',0),('Reproducción','Pausa y repetición|Velocidad 1 o 0,5',2),('Evidencia','Comparar 81 poses|y 61 fotogramas',3)])],
 'Solo es una demostración. La comunidad de LSB debe revisar el gesto y las señales faciales en contexto.')
