import type {
  BrandIntegrationConfig,
  IntegrationMode,
  IntegrationProvider,
  IntegrationReadiness,
} from "@/lib/brandops/types";

type IntegrationRow = {
  id: string;
  provider: IntegrationProvider;
  mode: IntegrationMode;
  settings: unknown;
  last_sync_at?: string | null;
  last_sync_status?: BrandIntegrationConfig["lastSyncStatus"] | null;
  last_sync_error?: string | null;
};

function hasMetaAccessToken() {
  return Boolean(process.env.META_ACCESS_TOKEN?.trim());
}

function hasGa4Credentials() {
  return Boolean(
    process.env.GA4_SERVICE_ACCOUNT_JSON?.trim() ||
      process.env.GA4_SERVICE_ACCOUNT_FILE?.trim() ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim(),
  );
}

export function normalizeIntegrationSettings(
  provider: IntegrationProvider,
  settings: unknown,
): BrandIntegrationConfig["settings"] {
  const source =
    settings && typeof settings === "object" && !Array.isArray(settings)
      ? (settings as Record<string, unknown>)
      : {};

  if (provider === "ga4") {
    return {
      propertyId:
        typeof source.propertyId === "string" && source.propertyId.trim()
          ? source.propertyId.trim()
          : undefined,
      timezone:
        typeof source.timezone === "string" && source.timezone.trim()
          ? source.timezone.trim()
          : "America/Sao_Paulo",
    };
  }

  if (provider === "meta") {
    return {
      adAccountId:
        typeof source.adAccountId === "string" && source.adAccountId.trim()
          ? source.adAccountId.trim()
          : undefined,
      manualFallback:
        typeof source.manualFallback === "boolean" ? source.manualFallback : true,
      syncWindowDays:
        typeof source.syncWindowDays === "number" && Number.isFinite(source.syncWindowDays)
          ? source.syncWindowDays
          : 30,
    };
  }

  return {
    manualFallback:
      typeof source.manualFallback === "boolean" ? source.manualFallback : true,
  };
}

export function getIntegrationReadiness(input: {
  provider: IntegrationProvider;
  mode: IntegrationMode;
  settings: BrandIntegrationConfig["settings"];
}): IntegrationReadiness {
  const { provider, mode, settings } = input;

  if (mode === "disabled") {
    return {
      level: "disabled",
      summary: "Integração desabilitada para esta loja.",
      issues: [],
    };
  }

  if (provider === "ink") {
    return {
      level: "ready",
      summary: "Upload manual ativo como origem comercial da loja.",
      issues: [],
    };
  }

  if (provider === "meta") {
    if (mode === "manual_csv") {
      return {
        level: "ready",
        summary: "Upload manual da Meta ativo como fonte operacional.",
        issues: [],
      };
    }

    const issues: string[] = [];
    if (!settings.adAccountId?.trim()) {
      issues.push("ID da conta de anúncios da Meta não configurado.");
    }
    if (!hasMetaAccessToken()) {
      issues.push("Token da Meta ausente no backend (META_ACCESS_TOKEN).");
    }

    if (issues.length) {
      return {
        level: "blocked",
        summary: "A integração da Meta não está pronta para sincronizar.",
        issues,
      };
    }

    if (!settings.manualFallback) {
      return {
        level: "warning",
        summary: "API pronta, mas sem contingência manual ativa.",
        issues: [],
      };
    }

    return {
      level: "ready",
      summary: "API pronta com fallback manual disponível.",
      issues: [],
    };
  }

  if (mode !== "api") {
    return {
      level: "blocked",
      summary: "O GA4 precisa estar em modo API para sincronizar.",
      issues: ["Ative o modo API do GA4 para esta loja."],
    };
  }

  const issues: string[] = [];
  if (!settings.propertyId?.trim()) {
    issues.push("Property ID do GA4 não configurado.");
  }
  if (!hasGa4Credentials()) {
    issues.push("Credencial do GA4 ausente no backend.");
  }

  if (issues.length) {
    return {
      level: "blocked",
      summary: "A integração do GA4 não está pronta para sincronizar.",
      issues,
    };
  }

  return {
    level: "ready",
    summary: "API pronta para leitura da propriedade configurada.",
    issues: [],
  };
}

export function getIntegrationBlockingMessage(
  readiness: IntegrationReadiness,
  fallback: string,
) {
  return readiness.issues.length ? readiness.issues.join(" ") : readiness.summary || fallback;
}

export function serializeBrandIntegration(row: IntegrationRow): BrandIntegrationConfig {
  const settings = normalizeIntegrationSettings(row.provider, row.settings);

  return {
    id: row.id,
    provider: row.provider,
    mode: row.mode,
    settings,
    lastSyncAt: row.last_sync_at ?? null,
    lastSyncStatus: row.last_sync_status ?? "idle",
    lastSyncError: row.last_sync_error ?? null,
    readiness: getIntegrationReadiness({
      provider: row.provider,
      mode: row.mode,
      settings,
    }),
  };
}
