"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Maximize2, Minus, Plus, Rotate3d, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TourScene } from "@/lib/tour";
import type { TourViewerHandle } from "./TourViewer";

// A biblioteca 3D só é baixada quando o visitante abre o tour
const TourViewer = dynamic(() => import("./TourViewer"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center font-inter text-sm text-white/60">Carregando tour…</div>
  ),
});

const ctrlCls =
  "flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80";

export function PropertyTour({ scenes }: { scenes: TourScene[] }) {
  const [sceneId, setSceneId]   = useState(scenes[0].id);
  const [expanded, setExpanded] = useState(false);
  const [hint, setHint]         = useState(true);
  const viewer = useRef<TourViewerHandle>(null);

  // Tela cheia por CSS: o Safari do iPhone não oferece tela cheia para elementos
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [expanded]);

  const current = scenes.find((s) => s.id === sceneId) ?? scenes[0];

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden bg-zinc-950",
        expanded ? "fixed inset-0 z-9999" : "h-[60svh] max-h-160 min-h-90"
      )}
    >
      <div className="relative min-h-0 flex-1">
        <TourViewer
          ref={viewer}
          scenes={scenes}
          sceneId={current.id}
          onSceneChange={setSceneId}
          wheelNeedsCtrl={!expanded}
          onInteract={() => setHint(false)}
        />

        <p className="pointer-events-none absolute left-3 top-3 z-20 max-w-[60%] truncate rounded-full bg-black/60 px-4 py-2 font-inter text-xs font-medium text-white backdrop-blur-sm">
          {current.name}
        </p>

        <div className="absolute right-3 top-3 z-20 flex flex-col gap-2">
          <button type="button" className={ctrlCls} onClick={() => setExpanded((v) => !v)} aria-label={expanded ? "Sair da tela cheia" : "Tela cheia"}>
            {expanded ? <X size={18} /> : <Maximize2 size={16} />}
          </button>
          <button type="button" className={cn(ctrlCls, "hidden sm:flex")} onClick={() => viewer.current?.zoomBy(20)} aria-label="Aproximar">
            <Plus size={18} />
          </button>
          <button type="button" className={cn(ctrlCls, "hidden sm:flex")} onClick={() => viewer.current?.zoomBy(-20)} aria-label="Afastar">
            <Minus size={18} />
          </button>
        </div>

        {hint && (
          <p className="pointer-events-none absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-black/60 px-4 py-2 font-inter text-xs text-white backdrop-blur-sm">
            <Rotate3d size={15} /> Arraste para olhar em volta
          </p>
        )}
      </div>

      {scenes.length > 1 && (
        <div className="flex shrink-0 gap-2 overflow-x-auto px-3 py-3">
          {scenes.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSceneId(s.id)}
              aria-current={s.id === current.id}
              className={cn(
                "shrink-0 rounded-full px-4 py-2 font-inter text-xs transition",
                s.id === current.id
                  ? "bg-amber-400 font-medium text-stone-950"
                  : "bg-white/10 text-white/80 hover:bg-white/20"
              )}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
