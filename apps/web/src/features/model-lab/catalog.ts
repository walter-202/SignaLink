export type Resource = {
  id: string; language: string; place: string; title: string; task: string; evidence: string;
  size: string; format: string; note: string; caveat: string; link: string; action: string;
};
export const resources: Resource[] = [
  {id:"bo",language:"LSB",place:"Bolivia",title:"Referencia v4",task:"Seña aislada",evidence:"En QA",
   size:"58 clases",format:"ONNX · 30 × 138",note:"19 palabras y expresiones, además de deletreo, números y espacio. Conservamos esta versión para comparar resultados.",
   caveat:"Experimental. El umbral de 0,50 requiere calibración. Falta evaluar con personas nuevas.",link:"https://github.com/freddxvill/Proyecto_Traductor_de_la_LSB",action:"Ver modelo original"},
  {id:"us",language:"ASL",place:"Estados Unidos",title:"Kaggle ASL Signs",task:"Seña aislada",evidence:"Ejecución local",
   size:"250 clases",format:"LiteRT · T × 543 × 3",note:"El mismo modelo admite secuencias de distinta duración. Para Bolivia probaríamos la misma idea con menos puntos y ejemplos locales.",
   caveat:"Prueba con datos sintéticos en CPU. La ficha indica MIT. Revisar las condiciones originales antes de reutilizar pesos o datos.",link:"https://huggingface.co/sign/kaggle-asl-signs-1st-place/tree/main",action:"Ver pesos y etiquetas"},
  {id:"ar",language:"LSA",place:"Argentina",title:"SignBart · LSA64",task:"Seña aislada",evidence:"Pesos publicados",
   size:"64 señas",format:"PyTorch · esqueleto",note:"Permite estudiar un modelo compacto y comparar su diseño con las versiones entrenadas en ASL. LSA64 tiene 3.200 videos de 10 participantes.",
   caveat:"Sin ejecución local. Participantes diestros sin experiencia previa. MIDUSI indica uso académico CC BY-NC-ND 4.0 para LSA64. Permisos de pesos por confirmar.",link:"https://github.com/TinhNguyen2312/SignBart#pretrained-weights",action:"Ver modelos entrenados"},
  {id:"art",language:"LSA",place:"Argentina",title:"LSA-T",task:"Señas continuas",evidence:"Conjunto de datos",
   size:"8.459 clips",format:"≈22 horas · subtítulos y puntos",note:"Las muestras muestran cómo identificar a quien está señando y alinear la secuencia con español. La edición actual y la del artículo tienen tamaños distintos.",
   caveat:"Los subtítulos pueden cortar una seña. Requiere revisión temporal y de derechos. No son 8.459 señas distintas.",link:"https://midusi.github.io/lsa-t/#samples",action:"Ver muestras de LSA"},
  {id:"cit",language:"ASL",place:"Estados Unidos",title:"ASL Citizen",task:"Seña aislada",evidence:"Conjunto de datos",
   size:"2.731 señas",format:"83.399 videos · 52 personas",note:"Modelo de referencia para organizar una recolección comunitaria con consentimiento y evaluar a participantes fuera del entrenamiento. Cifras de la versión 1.0.",
   caveat:"Datos para investigación. Microsoft indica que se debe consultar el uso comercial.",link:"https://www.microsoft.com/en-us/research/project/asl-citizen/",action:"Ver protocolo y licencia"},
  {id:"uni",language:"ASL / CSL",place:"EE. UU. y China",title:"Uni-Sign",task:"Señas continuas",evidence:"Pesos publicados",
   size:"≈1,19 GB",format:"PyTorch · How2Sign por pose",note:"Traducción de secuencias. Hay pesos separados para How2Sign, OpenASL y CSL-Daily. El tamaño mostrado corresponde al archivo de How2Sign.",
   caveat:"Uso de investigación. CC BY-NC 4.0. Estudiar fuera del teléfono. Sin ejecución local.",link:"https://huggingface.co/ZechengLi19/Uni-Sign/tree/main",action:"Ver archivos del modelo"}
];
export const proposals = [
  "Solicitar turno", "Consultar requisitos", "Preguntar el costo", "Saber dónde pagar", "Pedir ayuda",
  "Renovar un documento", "Consultar el estado", "Confirmar una cita", "Cambiar la fecha", "Cancelar un trámite",
  "Pedir que repitan", "Consultar horarios", "Pedir indicaciones", "Entregar documentos", "Solicitar una copia",
  "Corregir datos", "Entender un rechazo", "Reportar un extravío", "Pedir un intérprete", "Confirmar la recepción"
];
export type Batch={ taken:number[]; people:number; repeats:number };
export type Plan={ schema:"signalink.plan/1"; language:"LSB"; history:Batch[]; draft:Batch };
export function start():Plan{return {schema:"signalink.plan/1",language:"LSB",history:[],draft:{taken:[0,1,2,3,4],people:20,repeats:10}}}
export function total(b:Batch){return b.people*b.repeats*b.taken.length}
export function parsePlan(text:string):Plan {
  const p=JSON.parse(text);
  if(p?.schema!=="signalink.plan/1"||p.language!=="LSB"||!Array.isArray(p.history)||p.history.length>proposals.length) throw Error("Formato incompatible");
  const seen=new Set<number>();
  function checked(b:Batch, draft=false):Batch {
    if(!Array.isArray(b?.taken)||b.taken.length>proposals.length||(!draft&&!b.taken.length)||
       !Number.isInteger(b.people)||b.people<1||b.people>500||!Number.isInteger(b.repeats)||b.repeats<1||b.repeats>100) throw Error("Lote inválido");
    for(const n of b.taken){
      if(!Number.isInteger(n)||n<0||n>=proposals.length||seen.has(n)) throw Error("Intención inválida o repetida");
      seen.add(n);
    }
    return {taken:[...b.taken],people:b.people,repeats:b.repeats};
  }
  return {schema:"signalink.plan/1",language:"LSB",history:p.history.map((b:Batch)=>checked(b)),draft:checked(p.draft,true)};
}
export function commit(p:Plan):Plan {
  return parsePlan(JSON.stringify({...p,history:[...p.history,p.draft],draft:{...p.draft,taken:[]}}));
}
