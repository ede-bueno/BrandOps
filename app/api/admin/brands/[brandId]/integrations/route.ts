import { NextResponse } from "next/server";
import { requireBrandAccess, requireSuperAdmin } from "@/lib/brandops/admin";
import {
  normalizeIntegrationSettings,
  serializeBrandIntegration,
} from "@/lib/brandops/integration-readiness";
import {
  SUPPORTED_INTEGRATION_PROVIDERS,
  type IntegrationMode,
  type IntegrationProvider,
  isIntegrationProvider,
} from "@/lib/brandops/types";

const allowedProviders = new Set<IntegrationProvider>(SUPPORTED_INTEGRATION_PROVIDERS);
const allowedModes = new Set<IntegrationMode>(["manual_csv", "api", "disabled"]);

function isIntegrationMode(value: string): value is IntegrationMode {
  return allowedModes.has(value as IntegrationMode);
}

function serializeIntegrationRows(
  rows: Array<{
    id: string;
    provider: string;
    mode: string;
    settings: unknown;
    last_sync_at?: string | null;
    last_sync_status?: "idle" | "running" | "success" | "error" | null;
    last_sync_error?: string | null;
  }> | null,
) {
  return (rows ?? []).flatMap((row) => {
    if (!isIntegrationProvider(row.provider) || !isIntegrationMode(row.mode)) {
      return [];
    }

    return [
      serializeBrandIntegration({
        ...row,
        provider: row.provider,
        mode: row.mode,
      }),
    ];
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ brandId: string }> },
) {
  try {
    const { brandId } = await params;
    const { supabase } = await requireBrandAccess(request, brandId);

    const { data, error } = await supabase
      .from("brand_integrations")
      .select("id, provider, mode, settings, last_sync_at, last_sync_status, last_sync_error")
      .eq("brand_id", brandId)
      .in("provider", SUPPORTED_INTEGRATION_PROVIDERS)
      .order("provider");

    if (error) {
      throw error;
    }

    return NextResponse.json({ integrations: serializeIntegrationRows(data) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Falha ao carregar integrações." },
      { status: 400 },
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ brandId: string }> },
) {
  try {
    const { supabase } = await requireSuperAdmin(request);
    const { brandId } = await params;
    const body = await request.json();
    const updates = Array.isArray(body.integrations)
      ? (body.integrations as Array<{
          provider?: string;
          mode?: string;
          settings?: unknown;
        }>)
      : [];

    if (!updates.length) {
      throw new Error("Nenhuma integração informada para atualização.");
    }

    const rows = updates.map((entry) => {
      const provider = String(entry.provider ?? "").trim();
      const mode = String(entry.mode ?? "").trim();

      if (!isIntegrationProvider(provider) || !allowedProviders.has(provider)) {
        throw new Error(`Provedor inválido: ${provider || "desconhecido"}.`);
      }

      if (!isIntegrationMode(mode)) {
        throw new Error(`Modo inválido para ${provider}.`);
      }

      return {
        brand_id: brandId,
        provider,
        mode,
        settings: normalizeIntegrationSettings(provider, entry.settings),
      };
    });

    const { error } = await supabase
      .from("brand_integrations")
      .upsert(rows, { onConflict: "brand_id,provider" });

    if (error) {
      throw error;
    }

    const { data, error: refreshError } = await supabase
      .from("brand_integrations")
      .select("id, provider, mode, settings, last_sync_at, last_sync_status, last_sync_error")
      .eq("brand_id", brandId)
      .in("provider", SUPPORTED_INTEGRATION_PROVIDERS)
      .order("provider");

    if (refreshError) {
      throw refreshError;
    }

    return NextResponse.json({ integrations: serializeIntegrationRows(data) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Falha ao atualizar integrações." },
      { status: 400 },
    );
  }
}
