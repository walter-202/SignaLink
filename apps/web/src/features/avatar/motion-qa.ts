export const MOTION_URL = "/avatars/SignaLink_IK.glb?v=d09c27b06b06";
export const V5_URL = "/avatars/signalink_avatar_v5_refined.glb";
export const motionQA = process.env.NEXT_PUBLIC_SIGNALINK_MOTION_QA === "1";

export function resolveModel(configured: string | undefined, qa: boolean) {
  const model = configured?.trim();
  if (model === "off") return null;
  return model || (qa ? MOTION_URL : V5_URL);
}

export const motionStudies = [
  { clip: "HOLA", label: "Saludo", time: 1, view: "signing" },
  { clip: "DEMO_POINT", label: "Índice", time: 1.25, view: "signing" },
  { clip: "QA_DACTILO_S", label: "Estudio S", time: 0.55, view: "signing" },
  { clip: "DEMO_EYE_BLINK", label: "Parpadeo", time: 0.8, view: "portrait" },
  { clip: "DEMO_SHOULDER_STRESS", label: "Hombros", time: 1.75, view: "signing" },
] as const;
