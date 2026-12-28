import { z } from "zod";

// Tour virtual 360°: cada cena é um cômodo fotografado em 360° (imagem
// equiretangular, proporção 2:1). As passagens levam de um cômodo a outro.
// Ângulos em radianos, como no Photo Sphere Viewer. A primeira cena é o início.

const angle = z.number().finite();

export const tourLinkSchema = z.object({
  to:    z.string().min(1),
  yaw:   angle,
  pitch: angle,
});

export const tourSceneSchema = z.object({
  id:    z.string().min(1).max(64),
  name:  z.string().trim().min(1, "Dê um nome a cada cômodo do tour").max(60, "Nome de cômodo muito longo"),
  url:   z.url({ protocol: /^https$/, error: "Imagem do tour inválida" }),
  yaw:   angle,
  pitch: angle,
  links: z.array(tourLinkSchema).max(30),
});

export const tourSchema = z.object({
  scenes: z.array(tourSceneSchema).max(60, "Máximo de 60 cômodos por tour"),
});

export type TourLink  = z.infer<typeof tourLinkSchema>;
export type TourScene = z.infer<typeof tourSceneSchema>;
export type Tour      = z.infer<typeof tourSchema>;

/** Remove passagens que apontam para cômodos inexistentes ou para o próprio cômodo. */
export function pruneTour(tour: Tour): Tour {
  const ids = new Set(tour.scenes.map((s) => s.id));
  return {
    scenes: tour.scenes.map((s) => ({
      ...s,
      links: s.links.filter((l) => l.to !== s.id && ids.has(l.to)),
    })),
  };
}

/** Lê o JSON do banco. Devolve null se não houver tour ou se o conteúdo for inválido. */
export function parseTour(raw: unknown): Tour | null {
  const parsed = tourSchema.safeParse(raw);
  if (!parsed.success || parsed.data.scenes.length === 0) return null;
  return pruneTour(parsed.data);
}

/** Fotos 360° são 2:1; aceita pequena folga de arredondamento. */
export function isEquirectangular(width: number, height: number): boolean {
  if (width <= 0 || height <= 0) return false;
  return Math.abs(width / height - 2) <= 0.02;
}

/** Versão da foto adequada ao aparelho. Não corta: o recorte deformaria a esfera. */
export function panoramaUrl(url: string, width: number): string {
  if (!url.includes("res.cloudinary.com")) return url;
  return url.replace("/upload/", `/upload/c_limit,f_auto,q_auto:good,w_${width}/`);
}
