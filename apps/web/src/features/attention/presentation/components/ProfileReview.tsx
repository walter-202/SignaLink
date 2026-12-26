"use client";

import { motionQA, MOTION_URL, motionStudies } from "@/features/avatar/motion-qa";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Box } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import type { AvatarInspectionView } from "@/features/avatar/GltfAvatar";
import SceneErrorBoundary from "@/features/avatar/SceneErrorBoundary";

const AvatarScene = dynamic(() => import("@/features/avatar/AvatarScene"), {
  ssr: false,
  loading: () => <p role="status">Preparando el visor…</p>,
});

const views = [
  ["portrait", "Rostro"], ["three-quarter", "Tres cuartos"],
  ["profile", "Perfil"], ["front", "Cuerpo"],
] as const;
function ignorePlayback() {}

export function ProfileReview() {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<AvatarInspectionView>(motionQA ? "signing" : "portrait");
  const [study, setStudy] = useState<(typeof motionStudies)[number]>(motionStudies[0]);
  const [playing, setPlaying] = useState(false);
  const [loaded, setLoaded] = useState<string[]>([]);
  const ready = loaded.includes(study.clip);
  function changeOpen(next: boolean) {
    setPlaying(false);
    setLoaded([]);
    setOpen(next);
  }
  return (
    <section className="panel-card profile-review" aria-label="Revisión de diseño">
      <div className="profile-thumbnail" aria-hidden="true" />
      <div>
        <strong>Avatar · Perfil 3</strong>
        <p>{motionQA ? "Movimiento QA · Sin validación LSB" : "Prueba visual sin animaciones"}</p>
        <button type="button" onClick={() => changeOpen(true)} aria-haspopup="dialog">
          <Box size={15} aria-hidden="true" /> {motionQA ? "Revisar movimiento · 13,9 MB" : "Ver en 3D · 11,6 MB"}
        </button>
      </div>
      <Dialog open={open} onOpenChange={changeOpen} className="profile-modal"
        title="Avatar · Perfil 3" description={motionQA ? "Poses técnicas para revisión. Sin validación lingüística." : "Revisión de forma y vestuario. Las señas siguen a cargo del avatar V5."}>
        <div className="profile-scene">
          {open && (
            <SceneErrorBoundary>
              <AvatarScene modelUrl={motionQA ? MOTION_URL : "/avatars/signalink_perfil3.glb"}
                animationName={motionQA ? study.clip : ""} isPlaying={motionQA && playing}
                seekTime={motionQA ? study.time : undefined}
                speed={1} isLooping={motionQA} onAnimationsLoaded={motionQA ? setLoaded : ignorePlayback}
                onPlaybackEnded={ignorePlayback} autoFrame inspectionView={view} />
            </SceneErrorBoundary>
          )}
        </div>
        {motionQA && (
          <div role="group" className="profile-angles" aria-label="Estudios de movimiento">
            {motionStudies.map((item) => (
              <button type="button" key={item.clip} aria-pressed={item.clip === study.clip}
                disabled={!loaded.includes(item.clip)}
                onClick={() => { setPlaying(false); setStudy(item); setView(item.view); }}>
                {item.label}
              </button>
            ))}
            <button type="button" disabled={!ready} onClick={() => setPlaying((value) => !value)}>
              {playing ? "Pausar" : "Reproducir"}
            </button>
          </div>
        )}
        <div role="group" aria-label="Vista del modelo" className="profile-angles">
          {motionQA && <button type="button" aria-pressed={view === "signing"} onClick={() => setView("signing")}>Manos</button>}
          {views.map(([key, label]) => (
            <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}>
              {label}
            </button>
          ))}
        </div>
      </Dialog>
    </section>
  );
}
