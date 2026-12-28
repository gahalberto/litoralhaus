"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { getUploadSignature } from "@/actions/cloudinary";
import { isEquirectangular, panoramaUrl, pruneTour, type Tour, type TourScene } from "@/lib/tour";
import { cn } from "@/lib/utils";
import type { TourViewerHandle } from "@/components/tour/TourViewer";

const TourViewer = dynamic(() => import("@/components/tour/TourViewer"), { ssr: false });

const FOLDER    = "litoralhaus/tours";
const MAX_BYTES = 9.5 * 1024 * 1024; // o plano gratuito do Cloudinary aceita até 10 MB por imagem
const WIDTHS    = [6144, 4096];      // 4096 é a alternativa para celulares que limitam o canvas

/** Confere se a foto é 360° e reduz para um tamanho que o site consegue enviar e exibir. */
async function preparePanorama(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("não consegui abrir a imagem (use JPG)");
  try {
    if (!isEquirectangular(bitmap.width, bitmap.height)) {
      throw new Error("não é uma foto 360° completa (a largura precisa ser o dobro da altura)");
    }
    if (bitmap.width <= WIDTHS[0] && file.size <= MAX_BYTES) return file;

    for (const max of WIDTHS) {
      const width  = Math.min(max, bitmap.width);
      const canvas = document.createElement("canvas");
      canvas.width  = width;
      canvas.height = Math.round(width / 2);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.88));
      if (blob && blob.size <= MAX_BYTES) return blob;
    }
    throw new Error("a imagem ficou grande demais para enviar");
  } finally {
    bitmap.close();
  }
}

async function uploadPanorama(file: File): Promise<string> {
  const blob = await preparePanorama(file);
  const sig  = await getUploadSignature(FOLDER);
  const body = new FormData();
  body.append("file", blob, file.name);
  body.append("signature", sig.signature);
  body.append("timestamp", String(sig.timestamp));
  body.append("api_key",   sig.apiKey);
  body.append("folder",    FOLDER);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`, { method: "POST", body });
  if (!res.ok) throw new Error("o envio falhou, tente de novo");
  return (await res.json()).secure_url as string;
}

const btnCls =
  "rounded-md border border-input px-3 py-1.5 font-inter text-xs text-foreground transition hover:bg-accent disabled:opacity-40";

export function TourEditor({ value, onChange }: { value: Tour | null; onChange: (tour: Tour | null) => void }) {
  const scenes = value?.scenes ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(scenes[0]?.id ?? null);
  const [linkTo, setLinkTo]         = useState("");
  const [picking, setPicking]       = useState(false);
  const [progress, setProgress]     = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors]         = useState<string[]>([]);
  const [savedView, setSavedView]   = useState(false);
  const inputRef  = useRef<HTMLInputElement>(null);
  const viewerRef = useRef<TourViewerHandle>(null);

  // O envio é demorado: ao terminar, parte da lista atual, e não da que existia no início
  const latest = useRef(scenes);
  useEffect(() => { latest.current = scenes; });

  const selected = scenes.find((s) => s.id === selectedId) ?? scenes[0];
  const targets  = scenes.filter((s) => s.id !== selected?.id);
  const target   = targets.find((s) => s.id === linkTo) ?? targets[0];

  function commit(next: TourScene[]) {
    latest.current = next;
    onChange(next.length > 0 ? pruneTour({ scenes: next }) : null);
  }

  function patch(id: string, change: Partial<TourScene>) {
    commit(latest.current.map((s) => (s.id === id ? { ...s, ...change } : s)));
  }

  function select(id: string) {
    setSelectedId(id);
    setPicking(false);
    setSavedView(false);
  }

  async function handleFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    setErrors([]);
    setProgress({ done: 0, total: files.length });
    for (const [i, file] of files.entries()) {
      try {
        const url = await uploadPanorama(file);
        const id  = crypto.randomUUID();
        commit([
          ...latest.current,
          { id, name: `Cômodo ${latest.current.length + 1}`, url, yaw: 0, pitch: 0, links: [] },
        ]);
        if (latest.current.length === 1) select(id);
      } catch (err) {
        const why = err instanceof Error ? err.message : "erro desconhecido";
        setErrors((e) => [...e, `${file.name}: ${why}`]);
      }
      setProgress({ done: i + 1, total: files.length });
    }
    setProgress(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  function move(index: number, delta: number) {
    const next = [...scenes];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    commit(next);
  }

  function remove(scene: TourScene) {
    if (!window.confirm(`Tirar "${scene.name}" do tour? As passagens que levam a ele também saem.`)) return;
    commit(scenes.filter((s) => s.id !== scene.id));
    if (selected?.id === scene.id) setSelectedId(null);
    setPicking(false);
  }

  return (
    <div className="space-y-4">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <button
        type="button"
        disabled={!!progress}
        onClick={() => inputRef.current?.click()}
        className="flex w-full flex-col items-center gap-1 rounded-md border-2 border-dashed border-border px-6 py-6 transition-colors hover:border-amber-400/50 hover:bg-muted/30 disabled:opacity-60"
      >
        <span className="font-inter text-xs text-muted-foreground">
          {progress
            ? `Enviando foto ${Math.min(progress.done + 1, progress.total)} de ${progress.total}… não salve ainda`
            : <>Clique para <span className="text-amber-600 dark:text-amber-400">enviar fotos 360°</span></>}
        </span>
        <span className="font-inter text-[10px] text-muted-foreground/60">
          Uma foto por cômodo, exportada em 360° (largura igual ao dobro da altura)
        </span>
      </button>

      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded border border-destructive/30 bg-destructive/5 px-4 py-3 font-inter text-xs text-destructive">
          {errors.map((e, i) => <li key={i}>{e}</li>)}
        </ul>
      )}

      {selected && (
        <>
          <ul className="space-y-2">
            {scenes.map((s, i) => (
              <li
                key={s.id}
                className={cn(
                  "flex items-center gap-2 rounded-md border p-2",
                  s.id === selected.id ? "border-amber-400 bg-amber-400/5" : "border-border"
                )}
              >
                <button type="button" onClick={() => select(s.id)} aria-label={`Editar ${s.name}`} className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={panoramaUrl(s.url, 256)} alt="" className="h-10 w-20 rounded object-cover" />
                </button>
                <input
                  value={s.name}
                  maxLength={60}
                  aria-label={`Nome do cômodo ${i + 1}`}
                  onFocus={() => { if (s.id !== selected.id) select(s.id); }}
                  onChange={(e) => patch(s.id, { name: e.target.value })}
                  onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                  className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1.5 font-inter text-sm text-foreground outline-none focus:border-ring focus:ring-1 focus:ring-ring"
                />
                {i === 0 && (
                  <span className="hidden shrink-0 rounded bg-amber-400 px-1.5 py-0.5 font-inter text-[9px] font-bold uppercase text-black sm:block">Início</span>
                )}
                <button type="button" className={btnCls} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Subir ${s.name}`}>↑</button>
                <button type="button" className={btnCls} disabled={i === scenes.length - 1} onClick={() => move(i, 1)} aria-label={`Descer ${s.name}`}>↓</button>
                <button type="button" className={cn(btnCls, "text-destructive")} onClick={() => remove(s)} aria-label={`Tirar ${s.name}`}>✕</button>
              </li>
            ))}
          </ul>

          <div className="overflow-hidden rounded-md border border-border">
            <div className="h-80 bg-zinc-950">
              <TourViewer
                ref={viewerRef}
                scenes={scenes}
                sceneId={selected.id}
                onSceneChange={select}
                onPick={picking && target ? (point) => {
                  patch(selected.id, { links: [...selected.links, { to: target.id, ...point }] });
                  setPicking(false);
                } : undefined}
              />
            </div>

            <div className="space-y-3 p-3">
              <button
                type="button"
                className={btnCls}
                onClick={() => {
                  const pos = viewerRef.current?.getPosition();
                  if (!pos) return;
                  patch(selected.id, { yaw: pos.yaw, pitch: pos.pitch });
                  setSavedView(true);
                }}
              >
                {savedView ? "✓ Vista inicial definida" : "Começar o cômodo por esta vista"}
              </button>

              {target ? (
                <div className="flex flex-wrap items-center gap-2 font-inter text-xs text-muted-foreground">
                  <label htmlFor="tour-destino">Passagem para</label>
                  <select
                    id="tour-destino"
                    value={target.id}
                    onChange={(e) => setLinkTo(e.target.value)}
                    className="rounded-md border border-input bg-background px-2 py-1.5 text-xs text-foreground"
                  >
                    {targets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={() => setPicking((p) => !p)}
                    className={cn(btnCls, picking && "border-amber-400 bg-amber-400 text-stone-950 hover:bg-amber-300")}
                  >
                    {picking ? "Agora clique na porta, na foto (cancelar)" : "Marcar na foto"}
                  </button>
                </div>
              ) : (
                <p className="font-inter text-xs text-muted-foreground">
                  Envie outro cômodo para criar passagens entre eles.
                </p>
              )}

              {selected.links.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {selected.links.map((l, i) => {
                    const name = scenes.find((s) => s.id === l.to)?.name ?? "";
                    return (
                      <li key={i} className="flex items-center gap-2 rounded-full bg-muted px-3 py-1 font-inter text-xs text-foreground">
                        → {name}
                        <button
                          type="button"
                          aria-label={`Tirar passagem para ${name}`}
                          className="text-destructive"
                          onClick={() => patch(selected.id, { links: selected.links.filter((_, j) => j !== i) })}
                        >
                          ✕
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
