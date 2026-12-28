import { describe, expect, it } from "vitest";
import { isEquirectangular, panoramaUrl, parseTour, pruneTour, tourSchema, type TourScene } from "./tour";

const scene = (id: string, links: TourScene["links"] = []): TourScene => ({
  id, name: `Cômodo ${id}`, url: `https://res.cloudinary.com/x/image/upload/v1/${id}.jpg`, yaw: 0, pitch: 0, links,
});

describe("parseTour", () => {
  it("devolve null quando não há tour ou o conteúdo é inválido", () => {
    expect(parseTour(null)).toBeNull();
    expect(parseTour({ scenes: [] })).toBeNull();
    expect(parseTour({ scenes: [{ id: "a" }] })).toBeNull();
  });

  it("lê um tour válido", () => {
    const tour = { scenes: [scene("a", [{ to: "b", yaw: 1, pitch: 0 }]), scene("b")] };
    expect(parseTour(tour)).toEqual(tour);
  });
});

describe("pruneTour", () => {
  it("remove passagens para cômodos apagados e para o próprio cômodo", () => {
    const links = ["a", "b", "sumiu"].map((to) => ({ to, yaw: 0, pitch: 0 }));
    const out = pruneTour({ scenes: [scene("a", links), scene("b")] });
    expect(out.scenes[0].links.map((l) => l.to)).toEqual(["b"]);
  });
});

describe("tourSchema", () => {
  it("recusa endereço que não seja https e nome vazio", () => {
    expect(tourSchema.safeParse({ scenes: [{ ...scene("a"), url: "javascript:alert(1)" }] }).success).toBe(false);
    expect(tourSchema.safeParse({ scenes: [{ ...scene("a"), url: "http://x.com/a.jpg" }] }).success).toBe(false);
    expect(tourSchema.safeParse({ scenes: [{ ...scene("a"), name: "  " }] }).success).toBe(false);
  });
});

describe("isEquirectangular", () => {
  it("aceita 2:1 e recusa foto comum", () => {
    expect(isEquirectangular(6080, 3040)).toBe(true);
    expect(isEquirectangular(4001, 2000)).toBe(true);
    expect(isEquirectangular(4000, 3000)).toBe(false);
    expect(isEquirectangular(1920, 1080)).toBe(false);
    expect(isEquirectangular(0, 0)).toBe(false);
  });
});

describe("panoramaUrl", () => {
  it("reduz no Cloudinary sem cortar e não mexe em outros endereços", () => {
    expect(panoramaUrl("https://res.cloudinary.com/x/image/upload/v1/a.jpg", 4096))
      .toBe("https://res.cloudinary.com/x/image/upload/c_limit,f_auto,q_auto:good,w_4096/v1/a.jpg");
    expect(panoramaUrl("https://x.com/a.jpg", 4096)).toBe("https://x.com/a.jpg");
  });
});
