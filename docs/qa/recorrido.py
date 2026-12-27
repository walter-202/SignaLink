"""Build offline E2E documentation from the Chromium capture indices. Run at repo root."""
from pathlib import Path
import base64, json, sys
import os
web=Path(os.environ.get("SIGNALINK_EVIDENCE_DIR","apps/web"))
routes=[
 ("Asignación","Dos cuentas · una sola tarea pendiente",[
 ("01 02 03","¿Pasó calidad?","04","E02","Corrige la toma antes de compartirla."),
 ("04 05 06","¿Otra cuenta habilitada?","07","04","Pide el código a quien revisará la toma."),
 ("07 08 09","¿Permiso para compartir?","10","07","Sin permiso, detén el envío. Entrenar requiere permiso aparte.")]),
 ("Aprobación","B revisa el vídeo y A comprueba el resultado",[
 ("10 11","¿Vídeo íntegro y completo?","12","10","Si falla la verificación, actualiza la bandeja."),
 ("12","¿Glosa aceptable?","13","15","Pide repetir o rechaza con un motivo. Ver rutas alternativas."),
 ("13 14","¿Decisión guardada?","14","10","Comprueba el resultado en Enviadas o actualiza la tarea antes de reintentar.")]),
 ("Excepciones","Tres tomas distintas · repetir, rechazar o retirar",[
 ("15 16","¿Puede repetirse?","E01","17","Si corresponde excluirla, revisa el motivo de rechazo."),
 ("17","¿Rechazo confirmado?","10","17","Comprueba el motivo. Al confirmar, la toma queda excluida y puedes abrir otra."),
 ("18 19","¿Permiso retirado?","19","10","Mientras siga vigente, revisa el estado en Recibidas.")]),
 ("Estudio","Preparación y permisos · caso con cámara denegada",[
 ("E01 E02 E03","¿Permiso registrado?","E04","E02","No actives la cámara sin autorización."),
 ("E04 E05","¿Cámara disponible?","02","E05","Revisa el permiso del sitio. El paso 02 usa una toma ya guardada.")]),
 ("Atención","El personal ofrece ayuda y la persona elige cómo responder",[
 ("T01 T02 T03","¿Hay un mensaje?","T04","T02","Ofrece escribir o pedir apoyo sin forzar una opción."),
 ("T04 T05 T06","¿Intención correcta?","T07","T06","Corrige el texto junto a la persona."),
 ("T07 T08","¿Enviar la respuesta?","T09","T07","Revisa el borrador antes de compartirlo.")]),
 ("Diálogo","Confirmación, recuperación de errores y cierre",[
 ("T09 T10 T11","¿Envío confirmado?","T12","T11","Revisa la conversación antes de reintentar."),
 ("T12 T13","¿Se entendió el paso?","T14","T13","Ofrece otra explicación o apoyo humano."),
 ("T14 T15","¿Se puede cerrar?","H01","T12","Continúa la conversación mientras queden dudas.")]),
 ("Historial","Búsqueda y reapertura de una atención",[
 ("H01 H02 H03","¿Cargó el caso?","H04","H03","Conserva los filtros y reintenta."),
 ("H04 H05","¿Es el caso correcto?","H06","H01","Revisa la referencia antes de reabrir."),
 ("H06 H07","¿Sin otra atención activa?","T02","H07","Resuelve el conflicto y actualiza el historial.")]),
 ("Modelos","Banco LSB · evaluación y distribución en QA",[
 ("M01 M02 M03","¿Conserva los básicos?","M05","M04","r6 pierde HOLA. Se bloquea y se ensaya r7."),
 ("M04 M05 M06","¿r7 supera los controles?","M07","M03","No avances de etapa si existe una regresión."),
 ("M07 M08 M09","¿Mantener la candidata?","M09","M08","Vuelve a r5 y consulta el historial.")])]
steps={}
for p in sorted([*web.glob("E2E-*.json"),*web.glob("capturas-*.json")]):
 if not p.name.endswith(("-1440.json","-390.json")):continue
 for s in json.loads(p.read_text()):
  f=web/Path(s["file"]).name
  assert f.name.startswith("E2E-") and f.suffix==".png" and s["focus"]
  steps.setdefault(s["id"],{})[str(s["width"])]=s
assert len(steps)==55 and all(len(s)==2 for s in steps.values())
assert set(steps)=={i for _,_,rows in routes for ids,*_ in rows for i in ids.split()}
if "--html" in sys.argv:
 for pair in steps.values():
  for s in pair.values():s["img"]="data:image/png;base64,"+base64.b64encode((web/Path(s["file"]).name).read_bytes()).decode()
 data=json.dumps([routes,steps],ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
 Path("SignaLink-Mapa-E2E.html").write_text(Path(__file__).with_name("recorrido.html").read_text().replace("{{QA_DATA}}",data))
