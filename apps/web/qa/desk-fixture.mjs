// Component QA with an in-memory persistence adapter. No remote accounts or real video.
import { build } from "esbuild";

import { readFileSync } from "node:fs";

import { createRequire } from "node:module";
import { dirname } from "node:path";
const resolve = createRequire(import.meta.url).resolve;
// Resolve one React instance for the component and its UI dependencies.
const alias = Object.fromEntries(["react", "react-dom"].map((name) => [name, dirname(resolve(name))]));

const adapter = `
const start="2026-01-01T10:00:00Z";
const history=window.qa={messages:[],active:false};
export function createClient(){
 return {from(table){
   if(!["attentions","attention_messages"].includes(table))throw Error(table);
   let data,filters={};
   return {
     select(){return this},eq(key,v){filters[key]=v;return this},
     insert(v){data=v;return this},update(v){data=v;return this},
     async single(){
       if(table==="attentions"){
         if(history.active)throw Error("duplicate");
         if(data.procedure_type!=="Orientación general")throw Error("unexpected default");
         history.active=true;history.id=data.id;
         return {data:{id:data.id,reference:"QA-001",procedure_type:data.procedure_type,started_at:start,
          session_started_at:start,duration_minutes:0,status:"active",notes:"",notes_revision:0}};
       }
       if(!history.active||data.attention_id!==history.id||data.session_started_at!==start||
          data.sender!=="staff"||data.state!=="sent"||!["typed","frequent-phrase"].includes(data.source))throw Error("message");
       if(data.body==="Reintento"&&!history.failed){history.failed=true;return {error:{code:"fail"}}}
       if(data.body==="Respuesta demorada")await new Promise(resolve=>{window.release=resolve});history.messages.push(data);
       return {data:{...data,created_at:start}};
     },
     async maybeSingle(){
       if(!history.active||table!=="attentions"||filters.reference!=="QA-001"||filters.status!=="active"||
          filters.session_started_at!==start||data.status!=="completed")throw Error("transition");
       history.active=false;
       return {data:{duration_minutes:2,session_started_at:start}};
     }
   };
 }};
}`;
const code = `
import {createRoot} from "react-dom/client";
import {AttentionWorkspace} from "./src/features/attention/presentation/AttentionWorkspace";
import {useAttentionStore} from "./src/features/attention/application/attention-store";
import {CameraProvider} from "./src/features/camera";
import {SpeechRecognitionProvider} from "./src/features/communication";
import {SignRecognitionProvider} from "./src/features/sign-recognition";
window.switchSession=()=>useAttentionStore.setState(s=>({records:s.records.map(r=>({...r,sessionStartedAt:"2026-01-02T10:00:00Z",messages:[]})),messages:[],presentableId:null,replyId:null,draft:"",isSaving:false}));
window.reviewEmptyProposal=()=>useAttentionStore.setState({captureStatus:"reviewing",captureText:""});
useAttentionStore.setState({isReady:true});
createRoot(document.getElementById("root")).render(<CameraProvider><SpeechRecognitionProvider>
 <SignRecognitionProvider><AttentionWorkspace/></SignRecognitionProvider>
</SpeechRecognitionProvider></CameraProvider>);
`;
export const b = await build({
  alias,
  external: ["@mediapipe/tasks-vision", "onnxruntime-web/wasm"],
  stdin: { contents: code, loader: "tsx", resolveDir: process.cwd() },
  bundle: true,
  write: false,
  outfile: "flow.js",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
  plugins: [
    {
      name: "local-qa",
      setup(ctx) {
        ctx.onResolve(
          { filter: /^(@\/lib\/supabase\/client|next\/navigation|next\/dynamic)$/ },
          ({ path }) => ({ namespace: "local", path }),
        );
        ctx.onLoad({ filter: /.*/, namespace: "local" }, ({ path }) => ({
          resolveDir: process.cwd(),
          contents: path.startsWith("@/lib")
            ? adapter
            : path === "next/navigation"
              ? 'export const usePathname=()=>"/atender"'
              : 'import {lazy,createElement,Suspense} from "react";export default function dynamic(load){const C=lazy(load);return props=>createElement(Suspense,{fallback:null},createElement(C,props))}',
        }));
      },
    },
  ],
});
export const css =
  readFileSync("src/design-system/tokens.css", "utf8") +
  "\n" +
  readFileSync("src/app/globals.css", "utf8").replace(/^@import .*;$/gm, "") +
  "\n" +
  b.outputFiles.find((f) => f.path.endsWith(".css")).text;
