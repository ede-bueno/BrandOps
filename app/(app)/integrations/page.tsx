"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Loader2,
  Radar,
  RefreshCcw,
  ShieldCheck,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { useBrandOps } from "@/components/BrandOpsProvider";
import { PageHeader, SectionHeading, SurfaceCard } from "@/components/ui-shell";
import Link from "next/link";
import type {
  BrandIntegrationConfig,
  IntegrationMode,
  IntegrationProvider,
  IntegrationReadiness,
} from "@/lib/brandops/types";

type IntegrationFormState = Record<
  IntegrationProvider,
  {
    mode: IntegrationMode;
    propertyId: string;
    timezone: string;
    adAccountId: string;
    manualFallback: boolean;
    syncWindowDays: string;
  }
>;

const providerLabels: Record<IntegrationProvider, string> = {
  ink: "INK / INCI",
  meta: "Meta Ads",
  ga4: "Google Analytics 4",
};

const providerDescriptions: Record<IntegrationProvider, string> = {
  ink: "Base comercial e operacional vinda por CSV da plataforma de vendas.",
  meta: "Mídia paga com opção de manter upload manual como contingência, mesmo com API ligada.",
  ga4: "Tráfego, origem/mídia e eventos de funil por propriedade da loja.",
};

const providerEyebrows: Record<IntegrationProvider, string> = {
  ink: "Origem comercial",
  meta: "Aquisição",
  ga4: "Analytics",
};

const emptyIntegrationForm: IntegrationFormState = {
  ink: {
    mode: "manual_csv",
    propertyId: "",
    timezone: "America/Sao_Paulo",
    adAccountId: "",
    manualFallback: true,
    syncWindowDays: "30",
  },
  meta: {
    mode: "manual_csv",
    propertyId: "",
    timezone: "America/Sao_Paulo",
    adAccountId: "",
    manualFallback: true,
    syncWindowDays: "30",
  },
  ga4: {
    mode: "disabled",
    propertyId: "",
    timezone: "America/Sao_Paulo",
    adAccountId: "",
    manualFallback: false,
    syncWindowDays: "30",
  },
};

function toFormState(integrations: BrandIntegrationConfig[]): IntegrationFormState {
  const nextState: IntegrationFormState = structuredClone(emptyIntegrationForm);

  integrations.forEach((integration) => {
    nextState[integration.provider] = {
      mode: integration.mode,
      propertyId: integration.settings.propertyId ?? "",
      timezone: integration.settings.timezone ?? "America/Sao_Paulo",
      adAccountId: integration.settings.adAccountId ?? "",
      manualFallback:
        integration.settings.manualFallback ?? integration.provider !== "ga4",
      syncWindowDays: String(integration.settings.syncWindowDays ?? 30),
    };
  });

  return nextState;
}

function formatSyncLabel(integration?: BrandIntegrationConfig) {
  if (!integration) {
    return "Ainda não configurado";
  }

  if (!integration.lastSyncAt) {
    return "Sem sincronização registrada";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(integration.lastSyncAt));
}

function getReadinessLabel(readiness?: IntegrationReadiness) {
  if (!readiness) {
    return "sem preflight";
  }

  switch (readiness.level) {
    case "ready":
      return "pronto";
    case "warning":
      return "atenção";
    case "blocked":
      return "bloqueado";
    case "disabled":
      return "desligado";
    default:
      return "sem preflight";
  }
}

function getReadinessTone(readiness?: IntegrationReadiness) {
  switch (readiness?.level) {
    case "ready":
      return "border-secondary/20 bg-secondary-container/30 text-on-secondary-container";
    case "warning":
      return "border-primary/20 bg-primary/10 text-on-surface";
    case "blocked":
      return "border-error/20 bg-error-container/30 text-on-error-container";
    case "disabled":
      return "border-outline bg-surface-container-low text-on-surface-variant";
    default:
      return "border-outline bg-surface-container-low text-on-surface-variant";
  }
}

function getModeOptions(provider: IntegrationProvider) {
  if (provider === "ink") {
    return [
      {
        value: "manual_csv",
        label: "Upload manual",
      },
    ] as const;
  }

  if (provider === "ga4") {
    return [
      {
        value: "disabled",
        label: "Desabilitado",
      },
      {
        value: "api",
        label: "API",
      },
    ] as const;
  }

  return [
    {
      value: "manual_csv",
      label: "Upload manual",
    },
    {
      value: "api",
      label: "API + fallback manual",
    },
    {
      value: "disabled",
      label: "Desabilitado",
    },
  ] as const;
}

export default function IntegrationsPage() {
  const { activeBrand, profile, refreshActiveBrand, session } = useBrandOps();
  const [formState, setFormState] = useState<IntegrationFormState>(emptyIntegrationForm);
  const [serverIntegrations, setServerIntegrations] = useState<BrandIntegrationConfig[] | null>(
    null,
  );
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingGa4, setSyncingGa4] = useState(false);
  const [syncingMeta, setSyncingMeta] = useState(false);
  const [activeProvider, setActiveProvider] = useState<IntegrationProvider>("ink");

  useEffect(() => {
    setFormState(toFormState(activeBrand?.integrations ?? []));
    setNotice(null);
  }, [activeBrand?.id, activeBrand?.integrations]);

  useEffect(() => {
    let cancelled = false;

    async function loadServerIntegrations() {
      if (!activeBrand?.id || !session?.access_token) {
        setServerIntegrations(null);
        return;
      }

      const response = await fetch(`/api/admin/brands/${activeBrand.id}/integrations`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Falha ao carregar o preflight das integrações.");
      }

      if (!cancelled) {
        setServerIntegrations(
          Array.isArray(payload.integrations) ? (payload.integrations as BrandIntegrationConfig[]) : [],
        );
      }
    }

    loadServerIntegrations().catch((error) => {
      if (!cancelled) {
        console.error("Failed to load integration preflight:", error);
        setServerIntegrations(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [activeBrand?.id, session?.access_token]);

  const displayedIntegrations = useMemo(
    () => serverIntegrations ?? activeBrand?.integrations ?? [],
    [activeBrand?.integrations, serverIntegrations],
  );

  const integrationsMap = useMemo(
    () =>
      new Map(
        displayedIntegrations.map((integration) => [
          integration.provider,
          integration,
        ]),
      ),
    [displayedIntegrations],
  );

  if (!activeBrand) {
    return (
      <EmptyState
        title="Nenhuma marca selecionada"
        description="Selecione uma marca para configurar as origens de dados desta operação."
      />
    );
  }

  const canManageIntegrations = profile?.role === "SUPER_ADMIN";

  const current = integrationsMap.get(activeProvider);
  const currentState = formState[activeProvider];
  const currentReadiness = current?.readiness;
  const options = getModeOptions(activeProvider);
  const providerContextCard = {
    ink: {
      title: "Origem comercial manual",
      body: `A loja ${activeBrand.name} continua usando importação manual da INK, porque a plataforma não oferece API operacional.`,
      cta: null,
    },
    meta: {
      title: "Fallback e contingência",
      body:
        currentState.mode === "api"
          ? `A ${activeBrand.name} está preparada para operar Meta por API${currentState.manualFallback ? " com contingência manual" : ""}.`
          : `A ${activeBrand.name} segue em fluxo manual da Meta, com possibilidade de migração futura para API.`,
      cta: null,
    },
    ga4: {
      title: "Propriedade configurada",
      body:
        currentState.propertyId
          ? `A propriedade ${currentState.propertyId} está associada à marca ${activeBrand.name}.`
          : `A marca ${activeBrand.name} ainda não possui Property ID informado para o GA4.`,
      cta: currentState.propertyId ? "/traffic" : null,
    },
  }[activeProvider];

  const handleSave = async () => {
    if (!session?.access_token) {
      setNotice({ kind: "error", text: "Sessão inválida para atualizar integrações." });
      return;
    }

    try {
      setSaving(true);
      setNotice(null);

      const integrations = (["ink", "meta", "ga4"] as const).map((provider) => ({
        provider,
        mode: formState[provider].mode,
        settings:
          provider === "ga4"
            ? {
                propertyId: formState.ga4.propertyId || null,
                timezone: formState.ga4.timezone || "America/Sao_Paulo",
              }
            : provider === "meta"
              ? {
                  adAccountId: formState.meta.adAccountId || null,
                  manualFallback: formState.meta.manualFallback,
                  syncWindowDays: Number(formState.meta.syncWindowDays || 30),
                }
              : {
                  manualFallback: true,
                },
      }));

      const response = await fetch(`/api/admin/brands/${activeBrand.id}/integrations`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ integrations }),
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Falha ao salvar integrações.");
      }

      setServerIntegrations(
        Array.isArray(payload.integrations) ? (payload.integrations as BrandIntegrationConfig[]) : [],
      );
      await refreshActiveBrand();
      setNotice({
        kind: "success",
        text: "Integrações da loja atualizadas com sucesso.",
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Falha ao salvar integrações.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleGa4Sync = async () => {
    if (!session?.access_token) {
      setNotice({ kind: "error", text: "Sessão inválida para sincronizar o GA4." });
      return;
    }

    try {
      setSyncingGa4(true);
      setNotice(null);

      const response = await fetch(`/api/admin/brands/${activeBrand.id}/integrations/ga4/sync`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Falha ao sincronizar o GA4.");
      }

      await Promise.all([
        refreshActiveBrand(),
        fetch(`/api/admin/brands/${activeBrand.id}/integrations`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        })
          .then(async (integrationResponse) => {
            const integrationPayload = await integrationResponse.json();
            if (!integrationResponse.ok) {
              throw new Error(
                integrationPayload.error ?? "Falha ao atualizar o preflight das integrações.",
              );
            }
            setServerIntegrations(
              Array.isArray(integrationPayload.integrations)
                ? (integrationPayload.integrations as BrandIntegrationConfig[])
                : [],
            );
          }),
      ]);
      setNotice({
        kind: "success",
        text: `GA4 sincronizado com sucesso. ${payload.rows} linha(s) consolidadas de ${payload.startDate} até ${payload.endDate}.`,
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Falha ao sincronizar o GA4.",
      });
    } finally {
      setSyncingGa4(false);
    }
  };

  const handleMetaSync = async () => {
    if (!session?.access_token) {
      setNotice({ kind: "error", text: "Sessão inválida para sincronizar a Meta." });
      return;
    }

    try {
      setSyncingMeta(true);
      setNotice(null);

      const response = await fetch(`/api/admin/brands/${activeBrand.id}/integrations/meta/sync`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Falha ao sincronizar a Meta.");
      }

      await Promise.all([
        refreshActiveBrand(),
        fetch(`/api/admin/brands/${activeBrand.id}/integrations`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        })
          .then(async (integrationResponse) => {
            const integrationPayload = await integrationResponse.json();
            if (!integrationResponse.ok) {
              throw new Error(
                integrationPayload.error ?? "Falha ao atualizar o preflight das integrações.",
              );
            }
            setServerIntegrations(
              Array.isArray(integrationPayload.integrations)
                ? (integrationPayload.integrations as BrandIntegrationConfig[])
                : [],
            );
          }),
      ]);
      setNotice({
        kind: "success",
        text: `Meta sincronizada com sucesso. ${payload.rows} linha(s) consolidadas de ${payload.startDate} até ${payload.endDate}.`,
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "Falha ao sincronizar a Meta.",
      });
    } finally {
      setSyncingMeta(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Configuração por loja"
        title="Integrações"
        description="Defina a origem de cada dado por marca. O BrandOps mantém o fluxo manual disponível onde ele ainda é necessário e prepara a evolução para API sem quebrar a operação."
        badge={`Escopo atual: ${activeBrand.name}`}
        actions={
          canManageIntegrations ? (
            <button
              onClick={handleSave}
              disabled={saving}
              className="brandops-button brandops-button-primary"
            >
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Salvando
                </>
              ) : (
                "Salvar integrações"
              )}
            </button>
          ) : null
        }
      />

      {notice ? (
        <div
          className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${
            notice.kind === "success"
              ? "border-secondary/20 bg-secondary-container/30 text-on-secondary-container"
              : "border-error/20 bg-error-container/30 text-on-error-container"
          }`}
        >
          {notice.kind === "success" ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{notice.text}</span>
        </div>
      ) : null}

      {!canManageIntegrations ? (
        <div className="flex items-center gap-3 rounded-2xl border border-secondary/20 bg-secondary-container/20 px-4 py-3 text-sm text-on-surface">
          <ShieldCheck size={18} className="text-secondary" />
          <span>
            Você pode acompanhar o status e executar as sincronizações da sua loja. Alterações de configuração seguem restritas ao superadmin.
          </span>
        </div>
      ) : null}

      <section className="grid gap-4 lg:grid-cols-3">
        {(["ink", "meta", "ga4"] as const).map((provider) => {
          const integration = integrationsMap.get(provider);
          const isActive = activeProvider === provider;

          return (
            <button
              key={provider}
              type="button"
              onClick={() => setActiveProvider(provider)}
              className={`brandops-panel p-4 text-left transition-colors ${
                isActive ? "border-secondary/40 bg-secondary/5" : "hover:border-secondary/25"
              }`}
            >
              <p className="eyebrow mb-2">{providerEyebrows[provider]}</p>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-on-surface">{providerLabels[provider]}</h3>
                  <p className="mt-1 text-xs text-on-surface-variant">
                    {integration?.mode === "api"
                      ? "API ativa"
                      : integration?.mode === "disabled"
                        ? "Integração desligada"
                        : "Operação manual"}
                  </p>
                </div>
                <span className="status-chip">{getReadinessLabel(integration?.readiness)}</span>
              </div>
              <p className="mt-4 text-xs text-on-surface-variant">
                Última sync: {formatSyncLabel(integration)}
              </p>
            </button>
          );
        })}
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <SurfaceCard>
          <div className="flex flex-col gap-4 border-b border-outline pb-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <p className="eyebrow mb-2">{providerEyebrows[activeProvider]}</p>
              <h2 className="text-xl font-semibold text-on-surface">{providerLabels[activeProvider]}</h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-on-surface-variant">
                {providerDescriptions[activeProvider]}
              </p>
            </div>
            <div className="brandops-tabs overflow-x-auto">
              {(["ink", "meta", "ga4"] as const).map((provider) => (
                <button
                  key={provider}
                  type="button"
                  data-active={activeProvider === provider}
                  onClick={() => setActiveProvider(provider)}
                  className="brandops-tab"
                >
                  {providerLabels[provider]}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 space-y-5">
            <div className="rounded-3xl border border-outline bg-surface-container-low p-4 sm:p-5">
              <div className={`mb-4 rounded-2xl border px-4 py-3 text-sm ${getReadinessTone(currentReadiness)}`}>
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium capitalize">{getReadinessLabel(currentReadiness)}</p>
                  <span className="status-chip">{current?.lastSyncStatus ?? "idle"}</span>
                </div>
                <p className="mt-1">{currentReadiness?.summary ?? "Preflight ainda não carregado."}</p>
                {currentReadiness?.issues.length ? (
                  <ul className="mt-3 space-y-1 text-xs">
                    {currentReadiness.issues.map((issue) => (
                      <li key={issue}>• {issue}</li>
                    ))}
                  </ul>
                ) : null}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <label className="space-y-2 text-sm lg:col-span-2">
                  <span className="font-medium text-on-surface">Origem principal</span>
                  <select
                    value={currentState.mode}
                    onChange={(event) =>
                      setFormState((previous) => ({
                        ...previous,
                        [activeProvider]: {
                          ...previous[activeProvider],
                          mode: event.target.value as IntegrationMode,
                        },
                      }))
                    }
                    className="brandops-input w-full px-3 py-2.5"
                    disabled={!canManageIntegrations}
                  >
                    {options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                {activeProvider === "meta" ? (
                  <>
                    <label className="space-y-2 text-sm">
                      <span className="font-medium text-on-surface">ID da conta de anúncios</span>
                      <input
                        value={currentState.adAccountId}
                        onChange={(event) =>
                          setFormState((previous) => ({
                            ...previous,
                            meta: {
                              ...previous.meta,
                              adAccountId: event.target.value,
                            },
                          }))
                        }
                        className="brandops-input w-full px-3 py-2.5"
                        placeholder="act_1234567890"
                        disabled={!canManageIntegrations}
                      />
                    </label>
                    <label className="space-y-2 text-sm">
                      <span className="font-medium text-on-surface">Janela padrão de sync (dias)</span>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={currentState.syncWindowDays}
                        onChange={(event) =>
                          setFormState((previous) => ({
                            ...previous,
                            meta: {
                              ...previous.meta,
                              syncWindowDays: event.target.value,
                            },
                          }))
                        }
                        className="brandops-input w-full px-3 py-2.5"
                        disabled={!canManageIntegrations}
                      />
                    </label>
                    <label className="flex items-start gap-3 rounded-2xl border border-outline bg-white p-4 text-sm text-on-surface-variant lg:col-span-2">
                      <input
                        type="checkbox"
                        checked={currentState.manualFallback}
                        onChange={(event) =>
                          setFormState((previous) => ({
                            ...previous,
                            meta: {
                              ...previous.meta,
                              manualFallback: event.target.checked,
                            },
                          }))
                        }
                        className="mt-1"
                        disabled={!canManageIntegrations}
                      />
                      <span>
                        Manter upload manual da Meta como contingência mesmo com a API ligada.
                      </span>
                    </label>
                    <div className="flex items-end lg:col-span-2">
                      <button
                        type="button"
                        onClick={handleMetaSync}
                        disabled={
                          syncingMeta ||
                          current?.mode !== "api" ||
                          currentReadiness?.level === "blocked" ||
                          currentReadiness?.level === "disabled"
                        }
                        className="brandops-button brandops-button-secondary"
                      >
                        {syncingMeta ? (
                          <>
                            <Loader2 size={16} className="animate-spin" />
                            Sincronizando Meta
                          </>
                        ) : (
                          "Sincronizar Meta agora"
                        )}
                      </button>
                    </div>
                  </>
                ) : null}

                {activeProvider === "ga4" ? (
                  <>
                    <label className="space-y-2 text-sm">
                      <span className="font-medium text-on-surface">Property ID do GA4</span>
                      <input
                        value={currentState.propertyId}
                        onChange={(event) =>
                          setFormState((previous) => ({
                            ...previous,
                            ga4: {
                              ...previous.ga4,
                              propertyId: event.target.value,
                            },
                          }))
                        }
                        className="brandops-input w-full px-3 py-2.5"
                        placeholder="506034252"
                        disabled={!canManageIntegrations}
                      />
                    </label>
                    <label className="space-y-2 text-sm">
                      <span className="font-medium text-on-surface">Timezone da propriedade</span>
                      <input
                        value={currentState.timezone}
                        onChange={(event) =>
                          setFormState((previous) => ({
                            ...previous,
                            ga4: {
                              ...previous.ga4,
                              timezone: event.target.value,
                            },
                          }))
                        }
                        className="brandops-input w-full px-3 py-2.5"
                        placeholder="America/Sao_Paulo"
                        disabled={!canManageIntegrations}
                      />
                    </label>
                    <div className="flex items-end lg:col-span-2">
                      <button
                        type="button"
                        onClick={handleGa4Sync}
                        disabled={
                          syncingGa4 ||
                          current?.mode !== "api" ||
                          currentReadiness?.level === "blocked" ||
                          currentReadiness?.level === "disabled"
                        }
                        className="brandops-button brandops-button-secondary"
                      >
                        {syncingGa4 ? (
                          <>
                            <Loader2 size={16} className="animate-spin" />
                            Sincronizando GA4
                          </>
                        ) : (
                          "Sincronizar GA4 agora"
                        )}
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            </div>

            <div className="rounded-2xl border border-outline bg-surface-container-low p-4 text-sm text-on-surface-variant">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-on-surface">Última sincronização</p>
                  <p className="mt-1">{formatSyncLabel(current)}</p>
                </div>
                <span className="status-chip">{current?.lastSyncStatus ?? "idle"}</span>
              </div>
              {current?.lastSyncError ? (
                <p className="mt-3 text-error">{current.lastSyncError}</p>
              ) : null}
            </div>
          </div>
        </SurfaceCard>

        <SurfaceCard>
          <SectionHeading
            title="Modelo operacional"
            description="Resumo visual das regras, fallback e segurança desta área."
          />
          <div className="mt-5 grid gap-3">
            <article className="panel-muted flex items-start gap-3 p-4">
              <Link2 size={18} className="mt-0.5 text-secondary" />
              <div className="text-sm text-on-surface-variant">
                <p className="font-medium text-on-surface">Fonte por loja</p>
                <p className="mt-1">
                  Cada marca pode combinar `INK` manual, `Meta` por API e `GA4` desabilitado sem misturar contextos de origem.
                </p>
              </div>
            </article>
            {activeProvider === "meta" ? (
              <article className="panel-muted flex items-start gap-3 p-4">
                <RefreshCcw size={18} className="mt-0.5 text-secondary" />
                <div className="text-sm text-on-surface-variant">
                  <p className="font-medium text-on-surface">Fallback manual</p>
                  <p className="mt-1">
                    A integração da Meta pode ficar em API com contingência manual, sem perder auditoria do CSV.
                  </p>
                </div>
              </article>
            ) : null}
            <article className="panel-muted flex items-start gap-3 p-4">
              <ShieldCheck size={18} className="mt-0.5 text-secondary" />
              <div className="text-sm text-on-surface-variant">
                <p className="font-medium text-on-surface">Segredos não ficam aqui</p>
                <p className="mt-1">
                  Esta tela guarda apenas configuração não sensível por marca. Tokens e chaves devem
                  ficar em ambiente seguro do backend.
                </p>
              </div>
            </article>
            <article className="panel-muted flex items-start gap-3 p-4">
              <Radar size={18} className="mt-0.5 text-secondary" />
              <div className="text-sm text-on-surface-variant">
                <p className="font-medium text-on-surface">{providerContextCard.title}</p>
                <p className="mt-1">{providerContextCard.body}</p>
                {providerContextCard.cta ? (
                  <Link href={providerContextCard.cta} className="mt-3 inline-flex text-secondary hover:underline">
                    Abrir painel de tráfego →
                  </Link>
                ) : null}
              </div>
            </article>
          </div>
        </SurfaceCard>
      </section>
    </div>
  );
}
