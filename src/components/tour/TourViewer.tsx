"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Viewer, events } from "@photo-sphere-viewer/core";
import { MarkersPlugin, events as markerEvents, type MarkerConfig } from "@photo-sphere-viewer/markers-plugin";
import "@photo-sphere-viewer/core/index.css";
import "@photo-sphere-viewer/markers-plugin/index.css";
import { panoramaUrl, type TourScene } from "@/lib/tour";

export interface TourViewerHandle {
  getPosition: () => { yaw: number; pitch: number } | null;
  zoomBy: (delta: number) => void;
}

interface Props {
  scenes: TourScene[];
  sceneId: string;
  onSceneChange: (id: string) => void;
  /** Quando definido, o clique na foto devolve o ponto em vez de navegar (editor). */
  onPick?: (point: { yaw: number; pitch: number }) => void;
  /** Exige Ctrl/⌘ para dar zoom com a roda do mouse, para não prender a rolagem da página. */
  wheelNeedsCtrl?: boolean;
  onInteract?: () => void;
  ref?: Ref<TourViewerHandle>;
}

const LANG = {
  loading:    "Carregando…",
  loadError:  "Não foi possível carregar esta foto 360°",
  webglError: "Seu navegador não consegue mostrar o tour 360°",
  ctrlZoom:   "Segure Ctrl (ou ⌘) e role para dar zoom",
};

function passageMarker(id: string, yaw: number, pitch: number, label: string, onGo: () => void): MarkerConfig {
  // textContent, e não html: o nome do cômodo é texto livre
  const el = document.createElement("button");
  el.type = "button";
  el.className = "tour-passage";
  const dot = document.createElement("span");
  dot.className = "tour-passage-dot";
  dot.textContent = "↑";
  dot.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = "tour-passage-label";
  text.textContent = label;
  el.append(dot, text);
  el.setAttribute("aria-label", `Ir para ${label}`);
  // Mouse e toque chegam pelo evento select-marker; aqui só o teclado (detail 0)
  el.addEventListener("click", (e) => { if (e.detail === 0) onGo(); });
  return { id, position: { yaw, pitch }, element: el, anchor: "center center" };
}

export default function TourViewer({
  scenes, sceneId, onSceneChange, onPick, wheelNeedsCtrl = true, onInteract, ref,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef    = useRef<Viewer | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [failed, setFailed] = useState(false);

  // Os ouvintes do visualizador são registrados uma vez e leem sempre os valores atuais
  const latest = useRef({ scenes, sceneId, onSceneChange, onPick, onInteract });
  useEffect(() => {
    latest.current = { scenes, sceneId, onSceneChange, onPick, onInteract };
  });

  useImperativeHandle(ref, () => ({
    getPosition: () => viewerRef.current?.getPosition() ?? null,
    zoomBy: (delta) => {
      const v = viewerRef.current;
      if (v) v.animate({ zoom: Math.max(0, Math.min(100, v.getZoomLevel() + delta)), speed: 250 });
    },
  }), []);

  useEffect(() => {
    let v: Viewer;
    try {
      v = new Viewer({
        container: containerRef.current!,
        navbar: false,
        lang: LANG,
        defaultZoomLvl: 20,
        loadingTxt: LANG.loading,
        plugins: [MarkersPlugin],
      });
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
      return;
    }
    viewerRef.current = v;
    setViewer(v);

    v.addEventListener(events.ClickEvent.type, ({ data }) => {
      if (data.rightclick) return;
      latest.current.onPick?.({ yaw: data.yaw, pitch: data.pitch });
    });
    v.getPlugin<MarkersPlugin>(MarkersPlugin).addEventListener(
      markerEvents.SelectMarkerEvent.type,
      ({ marker }) => { if (!latest.current.onPick) latest.current.onSceneChange(marker.data.to); },
    );
    const interact = () => latest.current.onInteract?.();
    const el = containerRef.current!;
    el.addEventListener("pointerdown", interact);

    return () => {
      el.removeEventListener("pointerdown", interact);
      viewerRef.current = null;
      setViewer(null);
      v.destroy();
    };
  }, []);

  useEffect(() => {
    viewer?.setOption("mousewheelCtrlKey", wheelNeedsCtrl);
  }, [viewer, wheelNeedsCtrl]);

  const scene = scenes.find((s) => s.id === sceneId) ?? scenes[0];
  const url   = scene?.url;

  // Troca de cômodo
  useEffect(() => {
    if (!viewer || !url) return;
    const s = latest.current.scenes.find((x) => x.id === latest.current.sceneId) ?? latest.current.scenes[0];
    const width = window.innerWidth < 1024 ? 4096 : 6144;
    viewer.setPanorama(panoramaUrl(url, width), {
      position:   { yaw: s.yaw, pitch: s.pitch },
      zoom:       20,
      transition: { effect: "fade", rotation: false, speed: 700 },
    }).catch(() => { /* o visualizador já mostra a mensagem de erro */ });
  }, [viewer, url, sceneId]);

  // Passagens do cômodo atual
  const linksKey = JSON.stringify([
    scene?.id,
    scene?.links.map((l) => [l.to, l.yaw, l.pitch, scenes.find((s) => s.id === l.to)?.name]),
  ]);
  useEffect(() => {
    if (!viewer) return;
    const { scenes: all, sceneId: id } = latest.current;
    const current = all.find((s) => s.id === id) ?? all[0];
    const plugin  = viewer.getPlugin<MarkersPlugin>(MarkersPlugin);
    plugin.setMarkers((current?.links ?? []).flatMap((l, i) => {
      const target = all.find((s) => s.id === l.to);
      if (!target) return [];
      return [{
        ...passageMarker(`${current.id}-${i}`, l.yaw, l.pitch, target.name, () => latest.current.onSceneChange(l.to)),
        data: { to: l.to },
      }];
    }));
  }, [viewer, linksKey]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className={onPick ? "tour-picking h-full w-full" : "h-full w-full"} />
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center bg-zinc-900 px-6 text-center font-inter text-sm text-white/80">
          {LANG.webglError}
        </p>
      )}
    </div>
  );
}
