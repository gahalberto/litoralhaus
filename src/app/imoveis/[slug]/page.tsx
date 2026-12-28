import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bed, Bath, Maximize, Car, MapPin } from "lucide-react";
import { getPublicPropertyBySlug } from "@/lib/public-properties";
import { PROPERTY_TYPE_LABELS, PROPERTY_TYPE_PLURAL, REGION_LABELS, formatPrice } from "@/lib/property-config";
import { PropertyJsonLd, FaqJsonLd, type FaqItem } from "@/components/json-ld";
import { ViewTracker } from "@/components/ViewTracker";
import { PropertyGalleryWide } from "@/components/property-gallery-wide";
import { PropertyMediaTabs } from "@/components/property-media-tabs";
import { PropertyPricingCard } from "@/components/property-pricing-card";
import { parseTour } from "@/lib/tour";
import { Footer } from "@/components/sections/Footer";

const BASE = "https://litoralhaus.com.br";

// ─── Metadata dinâmica ────────────────────────────────────────────────────────

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPublicPropertyBySlug(slug);
  if (!p) return { title: "Imóvel não encontrado" };

  const canonicalUrl = `${BASE}/imoveis/${slug}`;

  const title =
    p.seoTitle ||
    `${PROPERTY_TYPE_LABELS[p.type]} em ${p.neighborhood}, ${p.city}`;

  // Monta descrição estruturada com dados reais (não usa campo "Descrição" do imóvel,
  // que pode conter formatação interna imprópria para meta tags)
  const descParts: string[] = [];
  {
    let intro = `${PROPERTY_TYPE_LABELS[p.type]} à venda em ${p.neighborhood}, ${p.city}.`;
    if (p.areaTotal)    intro += ` ${Number(p.areaTotal).toLocaleString("pt-BR")} m².`;
    if (p.bedrooms)     intro += ` ${p.bedrooms} dorm.`;
    if (p.parkingSpots != null) intro += ` ${p.parkingSpots} vaga${p.parkingSpots !== 1 ? "s" : ""}.`;
    descParts.push(intro);
    if (p.priceAsk)         descParts.push(`Preço: ${formatPrice(p.priceAsk)}.`);
    if (p.condoFee)         descParts.push(`Cond. ${formatPrice(p.condoFee)}/mês.`);
    if (p.acceptsFinancing) descParts.push("Aceita financiamento bancário.");
    descParts.push("Atendimento personalizado — Litoral Haus.");
  }
  const autoDesc = descParts.join(" ");
  const rawDesc = p.seoDescription || autoDesc;
  const description = rawDesc.length > 160 ? rawDesc.slice(0, 157) + "…" : rawDesc;

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: "website", locale: "pt_BR", url: canonicalUrl,
      siteName: "Litoral Haus", title, description,
      images: p.images[0] ? [{ url: p.images[0], width: 1200, height: 630, alt: p.title }] : [],
    },
    twitter: { card: "summary_large_image", title, description, images: p.images[0] ? [p.images[0]] : [] },
    robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  };
}

// ─── Página ───────────────────────────────────────────────────────────────────

export default async function PropertyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const p = await getPublicPropertyBySlug(slug);
  if (!p) notFound();
  const tourScenes = parseTour(p.tour)?.scenes ?? [];

  const canonicalUrl = `${BASE}/imoveis/${slug}`;
  const whatsappHref = `https://wa.me/5513955422935?text=${encodeURIComponent(
    `Olá! Tenho interesse no imóvel: ${p.title} — ${canonicalUrl}`
  )}`;
  const bairroUrl = p.bairro?.ativo
    ? `/regioes/${p.bairro.cidade.slug}/${p.bairro.slug}`
    : null;

  // H1 dinâmico estilo portal
  const h1Parts = [
    PROPERTY_TYPE_LABELS[p.type],
    "à venda",
    p.areaTotal ? `com ${Number(p.areaTotal).toLocaleString("pt-BR")}m²` : null,
    p.bedrooms != null ? `${p.bedrooms} ${p.bedrooms === 1 ? "quarto" : "quartos"}` : null,
    p.parkingSpots != null
      ? p.parkingSpots === 0 ? "sem vaga" : `${p.parkingSpots} ${p.parkingSpots === 1 ? "vaga" : "vagas"}`
      : null,
  ].filter(Boolean).join(", ");

  const specs = [
    { icon: <Maximize size={18} className="text-amber-500" />, value: p.areaTotal ? `${Number(p.areaTotal).toLocaleString("pt-BR")} m²` : "—", label: "Área total" },
    { icon: <Bed       size={18} className="text-amber-500" />, value: p.bedrooms  != null ? `${p.bedrooms}`  : "—", label: "Dormitórios" },
    { icon: <Car       size={18} className="text-amber-500" />, value: p.parkingSpots != null ? `${p.parkingSpots}` : "—", label: "Vagas" },
    { icon: <Bath      size={18} className="text-amber-500" />, value: p.bathrooms != null ? `${p.bathrooms}` : "—", label: "Banheiros" },
  ];

  // FAQ dinâmico baseado nos dados reais do imóvel
  const faqItems: FaqItem[] = [];
  faqItems.push({
    question: "Como entrar em contato sobre este imóvel?",
    answer:   `Entre em contato com a Litoral Haus pelo WhatsApp ${whatsappHref.split("?")[0].replace("https://wa.me/", "+").replace(/^(\d{2})(\d{2})/, "+$1 $2 ")} ou pelo site litoralhaus.com.br/contato. Nossa equipe responde em minutos.`,
  });
  if (p.priceAsk) {
    faqItems.push({
      question: `Qual o preço deste ${PROPERTY_TYPE_LABELS[p.type].toLowerCase()}?`,
      answer:   `O valor de venda é ${formatPrice(p.priceAsk)}${p.acceptsFinancing ? ", com possibilidade de financiamento bancário" : ""}.`,
    });
  }
  if (p.acceptsFinancing !== undefined) {
    faqItems.push({
      question: `Este ${PROPERTY_TYPE_LABELS[p.type].toLowerCase()} aceita financiamento bancário?`,
      answer:   p.acceptsFinancing
        ? "Sim, este imóvel aceita financiamento bancário. Entre em contato com a Litoral Haus para orientação sobre as melhores condições."
        : "Este imóvel não aceita financiamento bancário. Entre em contato para conhecer outras condições de pagamento.",
    });
  }
  if (p.condoFee) {
    faqItems.push({
      question: "Qual o valor do condomínio mensal?",
      answer:   `O condomínio é de ${formatPrice(p.condoFee)} por mês.`,
    });
  }
  if (p.parkingSpots != null) {
    faqItems.push({
      question: "Quantas vagas de garagem o imóvel possui?",
      answer:   p.parkingSpots === 0
        ? "O imóvel não possui vaga de garagem."
        : `O imóvel conta com ${p.parkingSpots} vaga${p.parkingSpots !== 1 ? "s" : ""} de garagem.`,
    });
  }
  if (p.areaTotal) {
    faqItems.push({
      question: "Qual a área total do imóvel?",
      answer:   `A área total é de ${Number(p.areaTotal).toLocaleString("pt-BR")} m²${p.areaUsable ? `, sendo ${Number(p.areaUsable).toLocaleString("pt-BR")} m² de área útil` : ""}.`,
    });
  }
  if (p.bedrooms != null) {
    faqItems.push({
      question: `Quantos ${p.bedrooms === 1 ? "quarto tem" : "quartos tem"} este imóvel?`,
      answer:   `O imóvel possui ${p.bedrooms} ${p.bedrooms === 1 ? "dormitório" : "dormitórios"}${p.suites ? `, sendo ${p.suites} suíte${p.suites !== 1 ? "s" : ""}` : ""}.`,
    });
  }
  faqItems.push({
    question: `Onde fica localizado este imóvel em ${p.city}?`,
    answer:   `O imóvel está localizado no bairro ${p.neighborhood}, em ${p.city}, SP — litoral de São Paulo.`,
  });

  return (
    <>
      <ViewTracker type="property" slug={p.slug} />
      <PropertyJsonLd
        slug={p.slug} title={p.title} description={p.description} type={p.type}
        city={p.city} neighborhood={p.neighborhood} region={p.region}
        priceAsk={p.priceAsk ? String(p.priceAsk) : null}
        priceRent={p.priceRent ? String(p.priceRent) : null}
        bedrooms={p.bedrooms} bathrooms={p.bathrooms}
        suites={p.suites} parkingSpots={p.parkingSpots}
        areaTotal={p.areaTotal ? String(p.areaTotal) : null}
        areaUsable={p.areaUsable ? String(p.areaUsable) : null}
        images={p.images}
        amenities={p.amenities.map((a) => a.amenity.label)}
        highlights={p.highlights.map((h) => h.highlight.label)}
        updatedAt={p.updatedAt.toISOString()}
      />
      <FaqJsonLd items={faqItems} />

      {/* ── Header escuro ──────────────────────────────────────────────────── */}
      <header className="bg-zinc-950">
        {/* Navegação */}
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="font-cormorant text-xl font-light tracking-wider text-white">
            Litoral Haus
          </Link>
          <nav className="hidden items-center gap-8 sm:flex">
            <Link href="/imoveis" className="font-inter text-xs uppercase tracking-widest text-white/60 transition hover:text-white">
              Imóveis
            </Link>
            <Link href="/comprar/guaruja" className="font-inter text-xs uppercase tracking-widest text-white/60 transition hover:text-white">
              Guarujá
            </Link>
            <Link href="/comprar/santos" className="font-inter text-xs uppercase tracking-widest text-white/60 transition hover:text-white">
              Santos
            </Link>
          </nav>
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-white/20 px-4 py-2 font-inter text-xs font-medium text-white transition hover:border-amber-400 hover:text-amber-400"
          >
            Fale com a gente
          </a>
        </div>

        {/* Breadcrumb */}
        <div className="border-t border-white/5">
          <nav aria-label="Breadcrumb" className="mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-6 py-3 font-inter text-xs text-white/40 whitespace-nowrap">
            <Link href="/" className="transition-colors hover:text-white">Litoral Haus</Link>
            <span className="select-none">/</span>
            <Link href={`/imoveis?type=${p.type}`} className="transition-colors hover:text-white">{PROPERTY_TYPE_PLURAL[p.type]}</Link>
            <span className="select-none">/</span>
            <Link href={`/imoveis?type=${p.type}&region=${p.region}`} className="transition-colors hover:text-white">{REGION_LABELS[p.region]}</Link>
            <span className="select-none">/</span>
            <Link
              href={bairroUrl ?? `/imoveis?type=${p.type}&region=${p.region}&neighborhood=${encodeURIComponent(p.neighborhood)}`}
              className="transition-colors hover:text-white"
            >
              {p.neighborhood}
            </Link>
            <span className="select-none">/</span>
            <span className="max-w-52 truncate text-white/60">{p.title}</span>
          </nav>
        </div>
      </header>

      {/* ── Galeria hero ───────────────────────────────────────────────────── */}
      <PropertyGalleryWide images={p.images} title={p.title} hasTour={tourScenes.length > 0} />

      {/* ── Grid principal ─────────────────────────────────────────────────── */}
      <main className="bg-gray-50 pb-28 lg:pb-20">
        <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-3">

            {/* ── Coluna esquerda (2/3) ──────────────────────────────────── */}
            <div className="min-w-0 space-y-8 lg:col-span-2">

              {/* Abas + compartilhar */}
              <div className="bg-white shadow-sm">
                <PropertyMediaTabs whatsappHref={whatsappHref} pageUrl={canonicalUrl} tourScenes={tourScenes} />
              </div>

              {/* Título + endereço */}
              <div className="bg-white p-6 shadow-sm">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <p className="font-inter text-[10px] uppercase tracking-widest text-amber-600">
                    {PROPERTY_TYPE_LABELS[p.type]} · {REGION_LABELS[p.region]}
                  </p>
                  {p.exclusive && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 font-inter text-[10px] font-bold uppercase tracking-widest text-white shadow-sm">
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                      </svg>
                      Exclusivo
                    </span>
                  )}
                </div>
                <h1 className="font-inter text-2xl font-bold leading-snug text-gray-900 sm:text-3xl">
                  {h1Parts}
                </h1>
                <div className="mt-3 flex items-center gap-1.5 text-gray-500">
                  <MapPin size={14} className="shrink-0 text-amber-500" />
                  <span className="font-inter text-sm">
                    {[
                      p.address,
                      p.showAddressNumber && p.addressNumber ? p.addressNumber : null,
                      p.neighborhood,
                      p.city,
                      "SP",
                    ].filter(Boolean).join(", ")}
                  </span>
                  {bairroUrl && (
                    <Link href={bairroUrl} className="font-inter text-xs text-amber-600 hover:underline">
                      Como é morar em {p.neighborhood} →
                    </Link>
                  )}
                </div>
              </div>

              {/* Características */}
              <div className="bg-white p-6 shadow-sm">
                <h2 className="mb-5 font-inter text-[11px] uppercase tracking-widest text-gray-400">
                  Características
                </h2>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {specs.map((s) => (
                    <div key={s.label} className="flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
                      {s.icon}
                      <div>
                        <p className="font-inter text-base font-bold text-gray-900">{s.value}</p>
                        <p className="font-inter text-[10px] uppercase tracking-wide text-gray-400">{s.label}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Extras: suítes, área útil */}
                {(p.suites || p.areaUsable) && (
                  <div className="mt-3 flex flex-wrap gap-3">
                    {p.suites != null && (
                      <span className="rounded-full bg-amber-50 px-3 py-1 font-inter text-xs text-amber-700">
                        {p.suites} suíte{p.suites !== 1 ? "s" : ""}
                      </span>
                    )}
                    {p.areaUsable && (
                      <span className="rounded-full bg-amber-50 px-3 py-1 font-inter text-xs text-amber-700">
                        {Number(p.areaUsable).toLocaleString("pt-BR")} m² úteis
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Descrição */}
              {p.description && (
                <div className="bg-white p-6 shadow-sm">
                  <h2 className="mb-4 font-inter text-[11px] uppercase tracking-widest text-gray-400">
                    Sobre o imóvel
                  </h2>
                  <div
                    className="article-content max-w-none"
                    dangerouslySetInnerHTML={{ __html: p.description }}
                  />
                </div>
              )}

              {/* Diferenciais + Comodidades + Proximidades */}
              {(p.highlights.length > 0 || p.amenities.length > 0 || p.proximities.length > 0) && (
                <div className="bg-white p-6 shadow-sm space-y-6">
                  {p.highlights.length > 0 && (
                    <div>
                      <h2 className="mb-4 font-inter text-[11px] uppercase tracking-widest text-gray-400">
                        Diferenciais
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        {p.highlights.map((h) => (
                          <span key={h.highlight.label} className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-inter text-xs text-amber-700">
                            {h.highlight.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {p.amenities.length > 0 && (
                    <div>
                      <h2 className="mb-4 font-inter text-[11px] uppercase tracking-widest text-gray-400">
                        Comodidades
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        {p.amenities.map((a) => (
                          <span key={a.amenity.label} className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1 font-inter text-xs text-gray-600">
                            {a.amenity.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {p.proximities.length > 0 && (
                    <div>
                      <h2 className="mb-4 font-inter text-[11px] uppercase tracking-widest text-gray-400">
                        Proximidades
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        {p.proximities.map((pr) => (
                          <span key={pr.proximity.label} className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-3 py-1 font-inter text-xs text-blue-700">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>
                            </svg>
                            {pr.proximity.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Perguntas frequentes */}
              {faqItems.length > 0 && (
                <div className="bg-white p-6 shadow-sm">
                  <h2 className="mb-4 font-inter text-[11px] uppercase tracking-widest text-gray-400">
                    Perguntas frequentes
                  </h2>
                  <div className="divide-y divide-gray-100">
                    {faqItems.map((item, i) => (
                      <details key={i} className="group py-3">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-inter text-sm font-medium text-gray-800 hover:text-amber-600">
                          {item.question}
                          <svg
                            className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-open:rotate-180"
                            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                          >
                            <path d="m6 9 6 6 6-6"/>
                          </svg>
                        </summary>
                        <p className="mt-2 font-inter text-sm text-gray-600">{item.answer}</p>
                      </details>
                    ))}
                  </div>
                </div>
              )}

              {/* Custos */}
              {(p.condoFee || p.iptu) && (
                <div className="bg-white p-6 shadow-sm">
                  <h2 className="mb-4 font-inter text-[11px] uppercase tracking-widest text-gray-400">
                    Custos mensais
                  </h2>
                  <div className="flex flex-wrap gap-6">
                    {p.condoFee && (
                      <div>
                        <p className="font-inter text-xl font-bold text-gray-900">{formatPrice(p.condoFee)}</p>
                        <p className="font-inter text-[11px] uppercase tracking-wide text-gray-400">Condomínio/mês</p>
                      </div>
                    )}
                    {p.iptu && (
                      <div>
                        <p className="font-inter text-xl font-bold text-gray-900">{formatPrice(p.iptu)}</p>
                        <p className="font-inter text-[11px] uppercase tracking-wide text-gray-400">IPTU/ano</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

            </div>

            {/* ── Coluna direita sticky (1/3) ────────────────────────────── */}
            <div className="lg:col-span-1">
              <div className="sticky top-6">
                <PropertyPricingCard
                  type={p.type}
                  priceAsk={p.priceAsk ? String(p.priceAsk) : null}
                  priceRent={p.priceRent ? String(p.priceRent) : null}
                  city={p.city}
                  neighborhood={p.neighborhood}
                  whatsappHref={whatsappHref}
                  acceptsFinancing={p.acceptsFinancing}
                  exclusive={p.exclusive}
                />

                {/* CTA secundário mobile — visível só em mobile, abaixo do card */}
                <div className="mt-4 rounded-xl border border-border bg-background p-4 text-center lg:hidden">
                  <p className="font-inter text-xs text-muted-foreground">
                    Dúvidas? Nossa equipe responde em minutos.
                  </p>
                </div>
              </div>
            </div>

          </div>
        </div>
      </main>

      <Footer />

      {/* ── Botão flutuante WhatsApp — só mobile ───────────────────────────── */}
      <div className="fixed bottom-0 left-0 right-0 z-50 p-4 lg:hidden">
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-3 rounded-2xl bg-[#25D366] py-4 font-inter text-base font-bold text-white shadow-2xl shadow-green-900/40 transition hover:bg-[#20b958] active:scale-[0.98]"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5 shrink-0">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
          </svg>
          Tenho interesse — falar agora
        </a>
      </div>
    </>
  );
}
