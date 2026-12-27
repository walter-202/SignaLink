"""Offline walkthrough with original PNGs, annotations and internal links. Requires ReportLab and DejaVu Sans."""
from recorrido import steps, routes, web, Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics
from reportlab.lib.utils import simpleSplit
for f,n in [('S','DejaVuSans'),('B','DejaVuSans-Bold')]:
 pdfmetrics.registerFont(TTFont(f,'/usr/share/fonts/truetype/dejavu/'+n+'.ttf'))
out='SignaLink-Recorrido-Visual.pdf'
c=canvas.Canvas(out,pagesize=(1000,780),pageCompression=1)
c.setTitle("SignaLink · Recorrido visual de QA")
ink='#112E45';teal='#07665B';grey='#456274';white='#ffffff';gold='#e86a11';pale='#ebf5f4'
def box(x,y,w,h,col):
 c.setFillColor(HexColor(col));c.roundRect(x,780-y-h,w,h,8,fill=1,stroke=0)
def txt(x,y,text,size=13,col=ink,bold=False,w=930):
 c.setFillColor(HexColor(col));font='B' if bold else 'S';c.setFont(font,size)
 for line in simpleSplit(text,font,size,w):
  c.drawString(x,780-y,line);y+=size*1.33
 return y
def jump(dest,x,y,w,h):
 c.linkRect('',dest,(x,780-y-h,x+w,780-y),relative=0,thickness=0)
def header(num,section):
 box(-15,-12,1030,66,ink)
 txt(32,35,'SignaLink     /     Guía visual',17,white,True)
 txt(360,34,section,14,'#91e6ce',True)
 txt(800,34,'Índice     /     '+str(num).zfill(2)+' de 56',13,white,True)
 jump('index',785,2,198,50)
def ss(s,x,y,mw,mh):
 w,h=s['width'],s['height'];sc=min(mw/w,mh/h);x+=(mw-w*sc)/2
 c.drawImage(str(web/Path(s["file"]).name),x,780-y-h*sc,w*sc,h*sc)
 f=s['focus'];c.setStrokeColor(HexColor(gold));c.setLineWidth(2)
 c.roundRect(x+f['x']*sc-1,780-y-(f['y']+f['h'])*sc-1,f['w']*sc+2,f['h']*sc+2,2,stroke=1,fill=0)
def marker(id,name):
 c.bookmarkPage(id)
 if name:c.addOutlineEntry(name,id)
marker('index','Recorridos');header(1,'QA    /    8 procesos')
txt(36,109,'Cómo recorrer SignaLink',32,ink,True)
txt(36,146,'Elige un proceso. Cada página reúne la misma acción en computadora y celular.',17,grey)
txt(36,170,'El marco naranja señala el control. Pulsa Índice para volver o sigue las decisiones al pie.',15,grey)
num=2
for i,(label,title,rows) in enumerate(routes):
 ids=[id for row in rows for id in row[0].split()]
 x=36+470*(i%2);y=200+i//2*103
 box(x,y,452,89,pale);txt(x+15,y+27,str(i+1)+'    '+label,17,teal,True)
 txt(x+15,y+52,title,13,ink,False,425);txt(x+15,y+75,'Páginas '+str(num)+'–'+str(num+len(ids)-1)+'    /    '+str(len(ids))+' pasos   →',11,grey,True)
 jump(ids[0],x,y,452,89);num+=len(ids)
txt(36,640,'Qué muestran las capturas',16,teal,True)
txt(36,667,'Chromium con datos sintéticos, escritorio a 1440 × 900 y emulación táctil a 390 × 844. Algunas imágenes incluyen toda la página. Las sesiones y el transporte de vídeo se simularon. Los ensayos de colaboración y modelos usan PostgreSQL local. La prueba temporal de Supabase QA se hizo por separado.',14,ink,False,915)
txt(36,745,'Los casos de repetición, rechazo y retiro corresponden a tomas distintas. No certifican señas en LSB.',13,grey,True)
c.showPage();num=1
for i,(label,title,rows) in enumerate(routes):
 for ids,q,yes,no,help in rows:
  for id in ids.split():
   pair=steps[id];s=pair['1440'];num+=1
   marker(id,label if id==rows[0][0].split()[0] else None)
   header(num,str(i+1)+'    /    '+label+'     ·     '+s['role'])
   txt(32,99,id+'    '+s['title'],25,ink,True)
   txt(32,138,'QUÉ HACER',12,teal,True);txt(505,138,'QUÉ COMPROBAR',12,teal,True)
   assert txt(32,162,s['action'],14,ink,False,440)<231
   assert txt(505,162,s['outcome'],14,ink,False,452)<231
   box(28,228,690,419,'#eef3f7');box(732,228,238,419,'#eef3f7')
   txt(39,249,'COMPUTADORA',10,grey,True);txt(745,249,'CELULAR   /   EMULADO',10,grey,True)
   ss(s,36,257,674,380);ss(pair['390'],736,257,230,380)
   txt(32,678,q,16,ink,True)
   txt(32,703,help,13,grey,False,525)
   for k,d in enumerate((yes,no)):
    x=580+k*200;box(x,660,190,74,pale if not k else '#fff1e4')
    txt(x+10,680,('SÍ' if not k else 'NO')+'   →   '+d,12,teal if not k else '#963c07',True)
    txt(x+10,699,steps[d]['1440']['title'],11,ink,False,174)
    jump(d,x,660,190,74)
   txt(32,760,'Chromium   /   Datos de prueba y sesiones simuladas     •     Las ramas son alternativas. La página siguiente muestra otra evidencia.',11,grey)
   c.showPage()
c.save()
