"use client";

import { useEffect, useState } from "react";
import { PropertyTour } from "@/components/tour/PropertyTour";
import { cn } from "@/lib/utils";
import type { TourScene } from "@/lib/tour";

const TABS = ["Fotos", "Tour Virtual", "Vídeo", "Mapa"] as const;
type Tab = typeof TABS[number];

interface Props {
  whatsappHref: string;
  pageUrl:      string;
  tourScenes:   TourScene[];
}

// Endereço do imóvel + #tour abre a página direto no tour (bom para mandar no WhatsApp)
const TOUR_HASH = "#tour";

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

export function PropertyMediaTabs({ whatsappHref, pageUrl, tourScenes }: Props) {
  const [active, setActive] = useState<Tab>("Fotos");
  const [copied, setCopied] = useState(false);
  const hasTour = tourScenes.length > 0;
  const tabs    = TABS.filter((tab) => tab !== "Tour Virtual" || hasTour);

  useEffect(() => {
    if (!hasTour) return;
    const openFromHash = () => {
      if (window.location.hash === TOUR_HASH) setActive("Tour Virtual");
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [hasTour]);

  function selectTab(tab: Tab) {
    setActive(tab);
    // Limpa o #tour ao sair, para o botão da galeria funcionar de novo
    if (tab !== "Tour Virtual" && window.location.hash === TOUR_HASH) {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
  }

  function copyLink() {
    navigator.clipboard.writeText(pageUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div id="tour" className="scroll-mt-4">
    <div className="flex min-w-0 flex-col border-b border-border sm:flex-row sm:items-center sm:justify-between">
      {/* Abas — wrap em mobile para não vazar */}
      <div className="flex flex-wrap">
        {tabs.map((tab) => (
          <button
            key={tab}
            onClick={() => selectTab(tab)}
            className={cn(
              "px-4 py-3 font-inter text-sm font-medium whitespace-nowrap transition-colors",
              active === tab
                ? "border-b-2 border-amber-500 text-amber-600"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Compartilhar */}
      <div className="flex items-center gap-1 border-t border-border px-3 py-2 sm:border-t-0 sm:pr-1">
        <span className="mr-1 font-inter text-[11px] uppercase tracking-widest text-muted-foreground">
          Compartilhar
        </span>

        {/* WhatsApp */}
        <a
          href={`https://wa.me/?text=${encodeURIComponent(pageUrl)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-green-50 hover:text-green-600"
          aria-label="Compartilhar no WhatsApp"
        >
          <WhatsAppIcon />
        </a>

        {/* Facebook */}
        <a
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-blue-50 hover:text-blue-600"
          aria-label="Compartilhar no Facebook"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
            <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
          </svg>
        </a>

        {/* Copiar link */}
        <button
          onClick={copyLink}
          className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
          aria-label="Copiar link"
          title={copied ? "Copiado!" : "Copiar link"}
        >
          {copied ? (
            <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4">
              <path d="M3 8l4 4 6-7" stroke="#16a34a" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4">
              <rect x="5" y="5" width="9" height="9" rx="1" stroke="currentColor" strokeWidth="1.3" />
              <path d="M11 5V3a1 1 0 00-1-1H3a1 1 0 00-1 1v7a1 1 0 001 1h2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          )}
        </button>
      </div>
    </div>

      {hasTour && active === "Tour Virtual" && <PropertyTour scenes={tourScenes} />}
    </div>
  );
}
