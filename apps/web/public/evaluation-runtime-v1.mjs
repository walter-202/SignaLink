// Adapter for the locally packaged ONNX Runtime Web 1.30.0 Emscripten module.
// HEAPU8 reflects the current linear memory capacity, not total browser RAM.
import initialize from "./onnxruntime/wasm/ort-wasm-simd-threaded.mjs";
let runtime;
export default async function start(options){
 runtime=await initialize(options);
 return runtime;
}
export function linearBytes(){
 return runtime?.HEAPU8?.buffer?.byteLength??null;
}
