"use client";

import { useEffect, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { PropertyType, PropertyStatus, Region } from "@prisma/client";

import { propertyFormSchema, type PropertyFormData } from "@/types/property";
import { createProperty, updateProperty } from "@/actions/properties";
import { slugify } from "@/lib/slugify";
import { fetchCep, formatCep, geocodeAddress } from "@/lib/cep";
import {
  PROPERTY_TYPE_LABELS,
  PROPERTY_STATUS_CONFIG,
  PURPOSE_CONFIG,
  REGION_LABELS,
} from "@/lib/property-config";
import { PropertyPurpose } from "@prisma/client";

import { Button }        from "@/components/ui/button";
import { Label }         from "@/components/ui/label";
import { Textarea }      from "@/components/ui/textarea";
import { Switch }        from "@/components/ui/switch";
import { Separator }     from "@/components/ui/separator";
import {
  Dialog, DialogContent, DialogHeader,
  DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { CatalogPicker }      from "@/components/admin/CatalogPicker";
import { ImageUploader }      from "@/components/admin/ImageUploader";
import { TourEditor }         from "@/components/admin/TourEditor";
import { OwnerSearchInput }   from "@/components/admin/OwnerSearchInput";
import { UserSearchInput }    from "@/components/admin/UserSearchInput";
import { RichTextEditor }     from "@/components/admin/RichTextEditor";
import { createHighlight, createAmenity, createProximity, type CatalogItem } from "@/actions/catalog";
import { createPropertyCategory } from "@/actions/property-categories";
import { cn }            from "@/lib/utils";
import type { UserSummary } from "@/actions/users";

// ─── Helpers de layout ────────────────────────────────────────────────────────

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-6 md:grid-cols-[200px_1fr]">
      <div className="pt-1">
        <p className="font-inter text-sm font-medium text-foreground">{title}</p>
        {description && (
          <p className="mt-1 font-inter text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

function FieldGroup({ children, cols = 2 }: { children: React.ReactNode; cols?: 2 | 3 | 4 }) {
  return (
    <div
      className={cn("grid gap-4", {
        "grid-cols-2": cols === 2,
        "grid-cols-3": cols === 3,
        "grid-cols-4": cols === 4,
      })}
    >
      {children}
    </div>
  );
}

function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="font-inter text-xs uppercase tracking-wider text-muted-foreground">
        {label}
      </Label>
      {children}
      {hint && !error && (
        <p className="font-inter text-[10px] text-muted-foreground/60">{hint}</p>
      )}
      {error && (
        <p className="font-inter text-[10px] text-destructive">{error}</p>
      )}
    </div>
  );
}

const inputCls =
  "w-full rounded-md border border-input bg-background px-3 py-2 font-inter text-sm text-foreground placeholder:text-muted-foreground/50 outline-none transition-colors focus:border-ring focus:ring-1 focus:ring-ring disabled:opacity-50";

const selectCls = cn(inputCls, "cursor-pointer appearance-none");

function formatBRL(raw: string) {
  const n = Number(raw);
  if (!raw || isNaN(n)) return "";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function CurrencyInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  placeholder?: string;
  className?: string;
}) {
  const [display, setDisplay] = useState(() => formatBRL(value ?? ""));

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value.replace(/\D/g, "");
    setDisplay(raw === "" ? "" : Number(raw).toLocaleString("pt-BR"));
    onChange(raw === "" ? undefined : raw);
  }

  function handleBlur() {
    setDisplay(formatBRL(value ?? ""));
  }

  return (
    <input
      type="text"
      inputMode="numeric"
      value={display}
      onChange={handleChange}
      onBlur={handleBlur}
      placeholder={placeholder}
      className={className}
    />
  );
}

// ─── PhoneInput: código do país editável + número formatado ─────────────────

function formatLocalPhone(digits: string, countryCode: string): string {
  const d = digits.slice(0, 13); // limite seguro
  if (countryCode !== "55") return d; // fora do BR: sem formatação automática
  // Brasil: DDD(2) + número(8 ou 9)
  const br = d.slice(0, 11);
  if (br.length === 0)  return "";
  if (br.length <= 2)   return br;
  if (br.length <= 6)   return `${br.slice(0, 2)} ${br.slice(2)}`;
  if (br.length <= 10)  return `${br.slice(0, 2)} ${br.slice(2, 6)}-${br.slice(6)}`;
  return `${br.slice(0, 2)} ${br.slice(2, 7)}-${br.slice(7)}`;
}

function parseStored(stored: string): { countryCode: string; local: string } {
  const s = stored.trim();
  if (!s) return { countryCode: "55", local: "" };
  // formato canônico: +CCNUMBER  ex: +5513955422935 ou +12125551234
  const m = s.match(/^\+?(\d{1,4})(\d*)$/);
  if (m) return { countryCode: m[1], local: m[2] };
  return { countryCode: "55", local: s.replace(/\D/g, "") };
}

function PhoneInput({
  value,
  onChange,
  className,
}: {
  value: string | undefined;
  onChange: (v: string) => void;
  className?: string;
}) {
  const parsed = parseStored(value ?? "");
  const [countryCode, setCountryCode] = useState(parsed.countryCode);
  const [local, setLocal]             = useState(parsed.local);

  function saveValue(cc: string, loc: string) {
    const digits = loc.replace(/\D/g, "");
    onChange(digits.length > 0 ? `+${cc}${digits}` : "");
  }

  function handleCountryCode(e: React.ChangeEvent<HTMLInputElement>) {
    const cc = e.target.value.replace(/\D/g, "").slice(0, 4);
    setCountryCode(cc);
    saveValue(cc, local);
  }

  function handleLocal(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value.replace(/\D/g, "");
    setLocal(raw);
    saveValue(countryCode, raw);
  }

  const display = formatLocalPhone(local, countryCode);
  const isBR    = countryCode === "55";

  return (
    <div className="flex gap-2">
      {/* Código do país */}
      <div className="relative flex shrink-0 items-center">
        <span className="pointer-events-none absolute left-3 select-none font-inter text-sm text-muted-foreground">+</span>
        <input
          type="text"
          inputMode="numeric"
          value={countryCode}
          onChange={handleCountryCode}
          placeholder="55"
          className={cn(className, "w-16 pl-6 text-center")}
          title="Código do país"
        />
      </div>
      {/* Número local */}
      <input
        type="tel"
        inputMode="numeric"
        value={display}
        onChange={handleLocal}
        placeholder={isBR ? "13 99999-9999" : "número"}
        className={cn(className, "flex-1")}
      />
    </div>
  );
}

// ─── Componente principal ──────────────────────────────────────────────────────

type InitialData = PropertyFormData & { id: string; refCode?: string };

type OwnerSummary = { id: string; name: string; phone: string; email: string | null; cpf: string | null } | null;
type CategoryItem = { id: string; name: string };

interface PropertyFormProps {
  highlights:    CatalogItem[];
  amenities:     CatalogItem[];
  proximities:   CatalogItem[];
  categories:    CategoryItem[];
  initialData?:  InitialData;
  initialOwner?: OwnerSummary;
  initialAgent?: UserSummary | null;
  initialCreatedBy?: UserSummary | null;
  isAdmin?:      boolean;
}

export function PropertyForm({
  highlights, amenities, proximities, categories: initialCategories, initialData,
  initialOwner, initialAgent, initialCreatedBy, isAdmin,
}: PropertyFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedOwner, setSelectedOwner] = useState<OwnerSummary>(initialOwner ?? null);
  const [selectedAgent, setSelectedAgent] = useState<UserSummary | null>(initialAgent ?? null);
  const [categories, setCategories] = useState<CategoryItem[]>(initialCategories);
  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [catName, setCatName] = useState("");
  const [catError, setCatError] = useState("");
  const [catPending, startCatTransition] = useTransition();
  const isEdit = !!initialData;

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    formState: { errors },
  } = useForm<PropertyFormData>({
    resolver: zodResolver(propertyFormSchema),
    defaultValues: initialData ?? {
      status:           PropertyStatus.DISPONIVEL,
      active:           true,
      acceptsFinancing: false,
      exclusive:        false,
      type:             PropertyType.APARTMENT,
      purposes:     [PropertyPurpose.VENDA],
      region:       Region.GUARUJA,
      isIsca:            false,
      featured:          false,
      showAddressNumber: false,
      categoryId:        "",
      reviewIntervalDays: "90",
      highlightIds:      [],
      amenityIds:        [],
      proximityIds:      [],
      averbada:          false,
      escritura:         false,
      placaImobiliaria:  false,
      localChaves:       "",
    },
  });

  // Auto-gera slug a partir do título (só no cadastro)
  const title = watch("title");
  useEffect(() => {
    if (!isEdit && title) setValue("slug", slugify(title), { shouldValidate: false });
  }, [title, setValue, isEdit]);

  // CEP auto-fill + geocoding
  const [cepStatus, setCepStatus] = useState<"idle" | "loading" | "error">("idle");
  const cepValue = watch("cep");
  useEffect(() => {
    const digits = (cepValue ?? "").replace(/\D/g, "");
    if (digits.length !== 8) {
      setCepStatus("idle");
      return;
    }
    setCepStatus("loading");
    fetchCep(digits).then(async (data) => {
      if (!data) {
        setCepStatus("error");
        return;
      }
      setValue("city",         data.localidade, { shouldValidate: true });
      setValue("neighborhood", data.bairro,      { shouldValidate: true });
      setValue("address",      data.logradouro,  { shouldValidate: true });
      setCepStatus("idle");

      // Geocoding em background — não bloqueia o formulário
      const coords = await geocodeAddress(data.logradouro, data.bairro, data.localidade, data.uf);
      if (coords) {
        setValue("latitude",  coords.lat);
        setValue("longitude", coords.lng);
      }
    });
  }, [cepValue, setValue]);

  // Seleção de destaques e comodidades
  const [selectedHighlights, setSelectedHighlights] = useState<string[]>(
    initialData?.highlightIds ?? []
  );
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>(
    initialData?.amenityIds ?? []
  );
  const [selectedProximities, setSelectedProximities] = useState<string[]>(
    initialData?.proximityIds ?? []
  );

  const active            = watch("active");
  const acceptsFinancing  = watch("acceptsFinancing");
  const exclusive         = watch("exclusive");
  const isIsca            = watch("isIsca");
  const averbada          = watch("averbada");
  const escritura         = watch("escritura");
  const placaImobiliaria  = watch("placaImobiliaria");
  const featured          = watch("featured");
  const showAddressNumber = watch("showAddressNumber");
  const seoTitle       = watch("seoTitle") ?? "";
  const seoDescription = watch("seoDescription") ?? "";

  function handleCreateCategory() {
    if (!catName.trim()) { setCatError("Nome obrigatório"); return; }
    startCatTransition(async () => {
      const res = await createPropertyCategory({ name: catName.trim() });
      if (!res.success) { setCatError(res.error); return; }
      const newCat = { id: res.id, name: catName.trim() };
      setCategories((prev) => [...prev, newCat].sort((a, b) => a.name.localeCompare(b.name)));
      setValue("categoryId", res.id);
      setCatName("");
      setCatError("");
      setCatDialogOpen(false);
    });
  }

  function onSubmit(data: PropertyFormData) {
    startTransition(async () => {
      const payload = {
        ...data,
        highlightIds:  selectedHighlights,
        amenityIds:    selectedAmenities,
        proximityIds:  selectedProximities,
        agentId:      selectedAgent?.id ?? "",
      };
      const result = isEdit
        ? await updateProperty(initialData.id, payload)
        : await createProperty(payload);
      if (!result.success) {
        setError("root", { message: result.error });
        return;
      }
      router.push("/admin/properties");
    });
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-10 pb-20">

      {/* ── Identificação ── */}
      <Section
        title="Identificação"
        description="Dados principais e visibilidade do imóvel."
      >
        {/* Título */}
        <Field label="Título *" error={errors.title?.message}>
          <input
            {...register("title")}
            placeholder="Ex: Cobertura Duplex Frente Mar — Enseada"
            className={inputCls}
          />
        </Field>

        {/* Slug + Ref */}
        <FieldGroup cols={2}>
          <Field
            label="Slug (URL) *"
            error={errors.slug?.message}
            hint="Gerado automaticamente — editável"
          >
            <input {...register("slug")} className={inputCls} />
          </Field>
          <Field
            label="Código de referência"
            hint={isEdit ? undefined : "Gerado com iniciais do corretor"}
          >
            {isEdit && initialData?.refCode ? (
              <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2">
                <span className="font-mono text-sm font-semibold tracking-widest text-foreground">
                  {initialData.refCode}
                </span>
                <span className="ml-auto font-inter text-[10px] text-muted-foreground/50">imutável</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-md border border-dashed border-border bg-muted/20 px-3 py-2">
                <span className="font-inter text-xs text-muted-foreground/60">
                  Gerado ao salvar · ex: GA0001
                </span>
              </div>
            )}
          </Field>
        </FieldGroup>

        {/* Finalidade — multi-select */}
        <Field label="Finalidade *" error={errors.purposes?.message}>
          <div className="flex flex-wrap gap-2">
            {Object.values(PropertyPurpose).map((p) => {
              const cfg = PURPOSE_CONFIG[p];
              const selected = (watch("purposes") ?? []).includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    const current = watch("purposes") ?? [];
                    const next = selected
                      ? current.filter((v) => v !== p)
                      : [...current, p];
                    setValue("purposes", next, { shouldValidate: true });
                  }}
                  className={cn(
                    "flex flex-1 min-w-22.5 items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 font-inter text-sm transition-all",
                    selected
                      ? "border-amber-400 bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-400 font-semibold shadow-sm"
                      : "border-border text-muted-foreground hover:border-amber-300 hover:text-foreground"
                  )}
                >
                  <span>{cfg.icon}</span>
                  {cfg.label}
                </button>
              );
            })}
          </div>
          <p className="font-inter text-[10px] text-muted-foreground/60">
            Selecione uma ou mais finalidades
          </p>
        </Field>

        {/* Tipo + Status */}
        <FieldGroup cols={2}>
          <Field label="Tipo do imóvel" error={errors.categoryId?.message}>
            <div className="flex gap-2">
              <select {...register("categoryId")} className={`${selectCls} flex-1 min-w-0`}>
                <option value="">— Tipo —</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => { setCatName(""); setCatError(""); setCatDialogOpen(true); }}
                  className="flex shrink-0 items-center rounded-lg border border-input px-2.5 font-inter text-xs text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                  title="Criar novo tipo"
                >
                  + Novo
                </button>
              )}
            </div>
          </Field>

          <Field label="Status *" error={errors.status?.message}>
            <select {...register("status")} className={selectCls}>
              {Object.values(PropertyStatus).map((s) => (
                <option key={s} value={s} className="bg-background">
                  {PROPERTY_STATUS_CONFIG[s].label}
                </option>
              ))}
            </select>
          </Field>
        </FieldGroup>

        {/* Ativo */}
        <label className={cn(
          "flex cursor-pointer items-center justify-between rounded-lg border px-4 py-3 transition-colors",
          active
            ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-800/50 dark:bg-emerald-400/5"
            : "border-border bg-muted/30 hover:bg-muted/50"
        )}>
          <div>
            <p className="font-inter text-sm font-medium text-foreground">
              {active ? "Imóvel Ativo" : "Imóvel Inativo"}
            </p>
            <p className="font-inter text-xs text-muted-foreground">
              {active ? "Visível no site e nas buscas" : "Oculto do site e das buscas"}
            </p>
          </div>
          <Switch
            checked={active}
            onCheckedChange={(v) => setValue("active", v)}
          />
        </label>

        {/* Financiamento */}
        <label className={cn(
          "flex cursor-pointer items-center justify-between rounded-lg border px-4 py-3 transition-colors",
          acceptsFinancing
            ? "border-blue-200 bg-blue-50/50 dark:border-blue-800/50 dark:bg-blue-400/5"
            : "border-border bg-muted/30 hover:bg-muted/50"
        )}>
          <div>
            <p className="font-inter text-sm font-medium text-foreground">
              {acceptsFinancing ? "Aceita Financiamento" : "Somente à Vista"}
            </p>
            <p className="font-inter text-xs text-muted-foreground">
              {acceptsFinancing ? "Banco aceita financiar este imóvel" : "Pagamento somente à vista"}
            </p>
          </div>
          <Switch
            checked={acceptsFinancing}
            onCheckedChange={(v) => setValue("acceptsFinancing", v)}
          />
        </label>

        {/* Exclusivo */}
        <label className={cn(
          "flex cursor-pointer items-center justify-between rounded-lg border px-4 py-3 transition-colors",
          exclusive
            ? "border-amber-200 bg-amber-50/50 dark:border-amber-800/50 dark:bg-amber-400/5"
            : "border-border bg-muted/30 hover:bg-muted/50"
        )}>
          <div>
            <p className="font-inter text-sm font-medium text-foreground">
              {exclusive ? "Imóvel Exclusivo" : "Não exclusivo"}
            </p>
            <p className="font-inter text-xs text-muted-foreground">
              {exclusive ? "Captação exclusiva da Litoral Haus" : "Disponível em outras imobiliárias"}
            </p>
          </div>
          <Switch
            checked={exclusive}
            onCheckedChange={(v) => setValue("exclusive", v)}
          />
        </label>

        {/* Isca + Destaque */}
        <FieldGroup cols={2}>
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-3 transition-colors hover:bg-muted/50">
            <div>
              <p className="font-inter text-sm font-medium text-foreground">Imóvel Isca</p>
              <p className="font-inter text-xs text-muted-foreground">
                Exibe na Landing Page como ativo de captação
              </p>
            </div>
            <Switch
              checked={isIsca}
              onCheckedChange={(v) => setValue("isIsca", v)}
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-3 transition-colors hover:bg-muted/50">
            <div>
              <p className="font-inter text-sm font-medium text-foreground">Destaque</p>
              <p className="font-inter text-xs text-muted-foreground">
                Aparece primeiro nas listagens
              </p>
            </div>
            <Switch
              checked={featured}
              onCheckedChange={(v) => setValue("featured", v)}
            />
          </label>
        </FieldGroup>
      </Section>

      <Separator />

      {/* ── Localização ── */}
      <Section
        title="Localização"
        description="Digite o CEP para preencher automaticamente."
      >
        {/* CEP + Região */}
        <FieldGroup cols={2}>
          <Field
            label="CEP"
            error={cepStatus === "error" ? "CEP não encontrado" : undefined}
          >
            <div className="relative">
              <input
                {...register("cep")}
                placeholder="00000-000"
                maxLength={9}
                className={inputCls}
                onChange={(e) => {
                  const formatted = formatCep(e.target.value);
                  e.target.value = formatted;
                  register("cep").onChange(e);
                }}
              />
              {cepStatus === "loading" && (
                <div className="absolute inset-y-0 right-3 flex items-center">
                  <svg
                    className="h-3.5 w-3.5 animate-spin text-muted-foreground"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden
                  >
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
                    <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="opacity-75" />
                  </svg>
                </div>
              )}
              {cepStatus === "error" && (
                <div className="absolute inset-y-0 right-3 flex items-center text-destructive">
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
                    <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M8 5v3.5M8 11h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </div>
              )}
            </div>
          </Field>
          <Field label="Região *" error={errors.region?.message}>
            <select {...register("region")} className={selectCls}>
              {Object.values(Region).map((r) => (
                <option key={r} value={r} className="bg-background">
                  {REGION_LABELS[r]}
                </option>
              ))}
            </select>
          </Field>
        </FieldGroup>

        {/* Campos preenchidos pelo CEP */}
        <FieldGroup cols={2}>
          <Field label="Cidade *" error={errors.city?.message}>
            <input
              {...register("city")}
              placeholder="Preenchido via CEP"
              className={cn(inputCls, cepStatus === "loading" && "animate-pulse")}
            />
          </Field>
          <Field label="Bairro *" error={errors.neighborhood?.message}>
            <input
              {...register("neighborhood")}
              placeholder="Preenchido via CEP"
              className={cn(inputCls, cepStatus === "loading" && "animate-pulse")}
            />
          </Field>
          <div className="col-span-2">
            <Field label="Logradouro">
              <input
                {...register("address")}
                placeholder="Preenchido via CEP"
                className={cn(inputCls, cepStatus === "loading" && "animate-pulse")}
              />
            </Field>
          </div>
        </FieldGroup>

        {/* Número + toggle público */}
        <FieldGroup cols={2}>
          <Field label="Número" hint="Ex: 123, s/n, Apto 42">
            <input
              {...register("addressNumber")}
              placeholder="123"
              className={inputCls}
            />
          </Field>
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-3 transition-colors hover:bg-muted/50">
            <div>
              <p className="font-inter text-sm font-medium text-foreground">Exibir número no site</p>
              <p className="font-inter text-xs text-muted-foreground">
                Por padrão ocultado — ative para mostrar publicamente
              </p>
            </div>
            <Switch
              checked={showAddressNumber}
              onCheckedChange={(v) => setValue("showAddressNumber", v)}
            />
          </label>
        </FieldGroup>
      </Section>

      <Separator />

      {/* ── Características ── */}
      <Section
        title="Características"
        description="Áreas e cômodos do imóvel."
      >
        <FieldGroup cols={4}>
          {(
            [
              { name: "bedrooms",     label: "Quartos"     },
              { name: "suites",       label: "Suítes"      },
              { name: "bathrooms",    label: "Banheiros"   },
              { name: "parkingSpots", label: "Vagas"       },
            ] as const
          ).map(({ name, label }) => (
            <Field key={name} label={label} error={errors[name]?.message}>
              <input
                {...register(name)}
                type="number"
                min={0}
                placeholder="0"
                className={inputCls}
              />
            </Field>
          ))}
        </FieldGroup>
        <FieldGroup cols={2}>
          <Field label="Área Total (m²)" error={errors.areaTotal?.message}>
            <input {...register("areaTotal")} type="number" step="0.01" placeholder="0,00" className={inputCls} />
          </Field>
          <Field label="Área Útil (m²)" error={errors.areaUsable?.message}>
            <input {...register("areaUsable")} type="number" step="0.01" placeholder="0,00" className={inputCls} />
          </Field>
        </FieldGroup>
      </Section>

      <Separator />

      {/* ── Financeiro ── */}
      <Section
        title="Financeiro"
        description="Valores em Reais (R$), sem formatação."
      >
        <FieldGroup cols={2}>
          <Field label="Preço de Venda (R$)" error={errors.priceAsk?.message}>
            <CurrencyInput
              value={watch("priceAsk")}
              onChange={(v) => setValue("priceAsk", v, { shouldValidate: true })}
              placeholder="R$ 2.500.000"
              className={inputCls}
            />
          </Field>
          <Field label="Preço de Locação (R$)">
            <CurrencyInput
              value={watch("priceRent")}
              onChange={(v) => setValue("priceRent", v, { shouldValidate: false })}
              placeholder="R$ 12.000"
              className={inputCls}
            />
          </Field>
          <Field label="Condomínio (R$)">
            <input {...register("condoFee")} type="number" step="0.01" min="0" className={inputCls} />
          </Field>
          <Field label="IPTU/ano (R$)">
            <input {...register("iptu")} type="number" step="0.01" min="0" className={inputCls} />
          </Field>
        </FieldGroup>
      </Section>

      <Separator />

      {/* ── Descrição ── */}
      <Section
        title="Descrição"
        description="Texto de venda exibido no anúncio."
      >
        <Field label="Descrição" error={errors.description?.message}>
          <RichTextEditor
            value={watch("description") ?? ""}
            onChange={(html) => setValue("description", html, { shouldValidate: true })}
          />
        </Field>
      </Section>

      <Separator />

      {/* ── Dados Privativos ── */}
      <Section
        title="Dados Privativos"
        description="Informações internas do imóvel, visíveis apenas para a equipe."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={cn(
            "flex cursor-pointer items-center justify-between rounded-lg border px-4 py-3 transition-colors",
            averbada ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-800/50 dark:bg-emerald-400/5" : "border-border bg-muted/30 hover:bg-muted/50"
          )}>
            <div>
              <p className="font-inter text-sm font-medium text-foreground">Averbada</p>
              <p className="font-inter text-xs text-muted-foreground">Registro averbado</p>
            </div>
            <Switch checked={averbada} onCheckedChange={(v) => setValue("averbada", v)} />
          </label>
          <label className={cn(
            "flex cursor-pointer items-center justify-between rounded-lg border px-4 py-3 transition-colors",
            escritura ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-800/50 dark:bg-emerald-400/5" : "border-border bg-muted/30 hover:bg-muted/50"
          )}>
            <div>
              <p className="font-inter text-sm font-medium text-foreground">Escritura</p>
              <p className="font-inter text-xs text-muted-foreground">Possui escritura</p>
            </div>
            <Switch checked={escritura} onCheckedChange={(v) => setValue("escritura", v)} />
          </label>
          <label className={cn(
            "flex cursor-pointer items-center justify-between rounded-lg border px-4 py-3 transition-colors",
            placaImobiliaria ? "border-amber-200 bg-amber-50/50 dark:border-amber-800/50 dark:bg-amber-400/5" : "border-border bg-muted/30 hover:bg-muted/50"
          )}>
            <div>
              <p className="font-inter text-sm font-medium text-foreground">Placa</p>
              <p className="font-inter text-xs text-muted-foreground">Tem placa da imobiliária</p>
            </div>
            <Switch checked={placaImobiliaria} onCheckedChange={(v) => setValue("placaImobiliaria", v)} />
          </label>
        </div>
        <Field label="Local das Chaves">
          <input
            {...register("localChaves")}
            placeholder="Ex: Com o porteiro, na imobiliária, com o proprietário..."
            className={inputCls}
          />
        </Field>
      </Section>

      <Separator />

      {/* ── Destaques ── */}
      <Section
        title="Destaques"
        description="Atributos exclusivos do imóvel. Selecione os que se aplicam ou adicione novos."
      >
        <CatalogPicker
          label="Destaque"
          items={highlights}
          selected={selectedHighlights}
          onChange={setSelectedHighlights}
          onAdd={createHighlight}
        />
      </Section>

      <Separator />

      {/* ── Comodidades ── */}
      <Section
        title="Comodidades"
        description="Infraestrutura do condomínio ou da propriedade."
      >
        <CatalogPicker
          label="Comodidade"
          items={amenities}
          selected={selectedAmenities}
          onChange={setSelectedAmenities}
          onAdd={createAmenity}
        />
      </Section>

      <Separator />

      {/* ── Proximidades ── */}
      <Section
        title="Proximidades"
        description="O que há perto do imóvel. Selecione os que se aplicam ou adicione novos."
      >
        <CatalogPicker
          label="Proximidade"
          items={proximities}
          selected={selectedProximities}
          onChange={setSelectedProximities}
          onAdd={createProximity}
        />
      </Section>

      <Separator />

      {/* ── Responsáveis ── */}
      <Section
        title="Responsáveis"
        description="Quem cadastrou e quem é o corretor responsável por este imóvel."
      >
        {initialCreatedBy && (
          <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3 mb-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-zinc-400 to-zinc-600 font-inter text-[11px] font-bold text-white">
              {initialCreatedBy.name.split(" ").map((n) => n[0]).slice(0, 2).join("").toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-inter text-xs uppercase tracking-wider text-muted-foreground mb-0.5">
                Cadastrado por
              </p>
              <p className="font-inter text-sm font-semibold text-foreground truncate">
                {initialCreatedBy.name}
              </p>
              <p className="font-inter text-xs text-muted-foreground truncate">{initialCreatedBy.email}</p>
            </div>
          </div>
        )}
        <Field label="Corretor Responsável" hint="Por padrão, o usuário que está cadastrando.">
          <UserSearchInput
            value={selectedAgent}
            onChange={(user) => {
              setSelectedAgent(user);
              setValue("agentId", user?.id ?? "");
            }}
            placeholder="Buscar corretor por nome ou e-mail…"
          />
        </Field>
      </Section>

      <Separator />

      {/* ── Proprietário (somente admin) ── */}
      <Section
        title="Proprietário"
        description="Dados internos do proprietário. Nunca exibidos no site público."
      >
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-400/20 dark:bg-amber-400/5">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="shrink-0 text-amber-600 dark:text-amber-400">
            <path d="M8 1a7 7 0 100 14A7 7 0 008 1zm0 3a1 1 0 110 2 1 1 0 010-2zm0 3.5v4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
          </svg>
          <p className="font-inter text-[11px] text-amber-700 dark:text-amber-400">
            Informações confidenciais — visíveis apenas no painel admin
          </p>
        </div>
        <OwnerSearchInput
          value={selectedOwner}
          onChange={(owner) => {
            setSelectedOwner(owner);
            setValue("ownerId",    owner?.id    ?? "");
            setValue("ownerName",  owner?.name  ?? "");
            setValue("ownerPhone", owner?.phone ?? "");
          }}
        />
      </Section>

      <Separator />

      {/* ── Revisão periódica ── */}
      <Section
        title="Revisão periódica"
        description="Defina de quantos em quantos dias este imóvel deve ser revisado. A próxima data é calculada automaticamente ao salvar."
      >
        <Field
          label="Intervalo de revisão (dias)"
          hint="Padrão: 90 dias. O sistema marcará o imóvel para revisão quando a data vencer."
          error={errors.reviewIntervalDays?.message}
        >
          <div className="flex items-center gap-3">
            <input
              {...register("reviewIntervalDays")}
              type="number"
              min="7"
              max="365"
              className={`${inputCls} w-28`}
            />
            <span className="font-inter text-sm text-muted-foreground">dias</span>
          </div>
        </Field>
      </Section>

      <Separator />

      {/* ── SEO ── */}
      <Section
        title="SEO"
        description="Controle o que o Google indexa. Impacto direto no ranqueamento."
      >
        <Field
          label={`SEO Title — ${seoTitle.length}/70`}
          error={errors.seoTitle?.message}
          hint="Palavra-chave principal no início. Ex: Cobertura Frente Mar Guarujá"
        >
          <input
            {...register("seoTitle")}
            maxLength={70}
            placeholder="Cobertura Duplex Frente Mar — Enseada, Guarujá | Litoral Haus"
            className={inputCls}
          />
        </Field>
        <Field
          label={`SEO Description — ${seoDescription.length}/160`}
          error={errors.seoDescription?.message}
          hint="Tom de urgência + diferencial + CTA. Máx. 160 caracteres."
        >
          <Textarea
            {...register("seoDescription")}
            maxLength={160}
            rows={3}
            placeholder="Cobertura duplex de 380m² com vista 360° para o mar. 4 suítes, 4 vagas, piscina privativa. Exclusividade total. Consulte disponibilidade."
            className="font-inter text-sm"
          />
        </Field>
      </Section>

      <Separator />

      {/* ── Mídia ── */}
      <Section
        title="Mídia"
        description="Arraste ou selecione as fotos. A primeira será a capa."
      >
        <ImageUploader
          value={(watch("imagesRaw") ?? "").split("\n").filter(Boolean)}
          onChange={(urls) => setValue("imagesRaw", urls.join("\n"), { shouldValidate: false })}
        />
      </Section>

      <Separator />

      {/* ── Tour virtual ── */}
      <Section
        title="Tour virtual 360°"
        description="Envie uma foto 360° de cada cômodo e marque as passagens entre eles. O primeiro da lista abre o tour."
      >
        <TourEditor
          value={watch("tour") ?? null}
          onChange={(tour) => setValue("tour", tour, { shouldValidate: false, shouldDirty: true })}
        />
        {errors.tour && (
          <p className="font-inter text-xs text-destructive">
            Confira o tour: cada cômodo precisa ter um nome.
          </p>
        )}
      </Section>

      {/* ── Dialog: criar tipo de imóvel ── */}
      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent showCloseButton>
          <DialogHeader>
            <DialogTitle>Novo tipo de imóvel</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="flex flex-col gap-1.5">
              <Label className="font-inter text-xs uppercase tracking-wider text-muted-foreground">
                Nome
              </Label>
              <input
                autoFocus
                value={catName}
                onChange={(e) => { setCatName(e.target.value); setCatError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleCreateCategory(); } }}
                placeholder="Ex: Cobertura, Mansão, Loja…"
                className={inputCls}
              />
              {catError && (
                <p className="font-inter text-[11px] text-destructive">{catError}</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setCatDialogOpen(false)}
              className="rounded-lg border border-input px-4 py-2 font-inter text-xs text-muted-foreground hover:bg-accent transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleCreateCategory}
              disabled={catPending}
              className="rounded-lg border border-amber-400 bg-amber-400 px-4 py-2 font-inter text-xs font-medium text-stone-950 hover:bg-amber-300 disabled:opacity-50 transition-colors"
            >
              {catPending ? "Criando…" : "Criar tipo"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Erros globais + Submit ── */}
      {errors.root && (
        <p className="rounded border border-destructive/30 bg-destructive/5 px-4 py-3 font-inter text-xs text-destructive">
          {errors.root.message}
        </p>
      )}

      <div className="sticky bottom-0 flex items-center justify-between border-t border-border bg-background/95 px-0 py-4 backdrop-blur">
        <Button
          type="button"
          variant="ghost"
          onClick={() => router.push("/admin/properties")}
          disabled={isPending}
          className="font-inter text-xs"
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={isPending}
          className="min-w-40 rounded-none border border-amber-400 bg-amber-400 font-inter text-xs font-medium uppercase tracking-widest text-stone-950 hover:bg-transparent hover:text-amber-600 dark:hover:text-amber-400"
        >
          {isPending ? "Salvando..." : isEdit ? "Salvar Alterações" : "Cadastrar Imóvel"}
        </Button>
      </div>
    </form>
  );
}
