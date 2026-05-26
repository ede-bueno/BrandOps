import type { SupabaseClient } from "@supabase/supabase-js";
import type { MetaRowPayload } from "@/lib/brandops/canonical-ingest";
import {
  buildMetaPerformanceConflictKey,
  upsertMetaPerformanceRows,
} from "@/lib/brandops/media-performance";

const PURCHASE_ACTION_PRIORITY = [
  "offsite_conversion.fb_pixel_purchase",
  "onsite_web_purchase",
  "purchase",
  "omni_purchase",
  "onsite_web_app_purchase",
  "web_in_store_purchase",
  "web_app_in_store_purchase",
] as const;

const ADD_TO_CART_ACTION_PRIORITY = [
  "offsite_conversion.fb_pixel_add_to_cart",
  "onsite_web_add_to_cart",
  "add_to_cart",
  "omni_add_to_cart",
  "onsite_web_app_add_to_cart",
] as const;

type MetaActionRow = {
  action_type?: string;
  value?: string;
};

type MetaInsightsRow = {
  account_name?: string;
  campaign_name?: string;
  adset_name?: string;
  ad_name?: string;
  publisher_platform?: string;
  platform_position?: string;
  impression_device?: string;
  date_start?: string;
  date_stop?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  clicks?: string;
  inline_link_clicks?: string;
  ctr?: string;
  inline_link_click_ctr?: string;
  actions?: MetaActionRow[];
  action_values?: MetaActionRow[];
};

type MetaApiResponse = {
  data?: MetaInsightsRow[];
  paging?: {
    next?: string;
  };
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
};

type FetchMetaInsightsOptions = {
  adAccountId: string;
  startDate: string;
  endDate: string;
};

export type MetaIntegrationSettings = {
  adAccountId?: string | null;
  manualFallback?: boolean;
  syncWindowDays?: number | null;
};

export type MetaSyncResult = {
  startDate: string;
  endDate: string;
  rows: number;
  inserted: number;
  updated: number;
  syncedAt: string;
};

function getMetaAccessToken() {
  const token = process.env.META_ACCESS_TOKEN?.trim();
  if (!token) {
    throw new Error("META_ACCESS_TOKEN não configurada.");
  }

  return token;
}

function getMetaApiVersion() {
  return process.env.META_API_VERSION?.trim() || "v19.0";
}

function normalizeAdAccountId(adAccountId: string) {
  const normalized = adAccountId.trim();
  if (!normalized) {
    throw new Error("ID da conta de anúncios da Meta não informado.");
  }

  return normalized.startsWith("act_") ? normalized : `act_${normalized}`;
}

function toNumber(value?: string | null) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toInteger(value?: string | null) {
  return Math.round(toNumber(value));
}

function pickActionValue(
  rows: MetaActionRow[] | undefined,
  priority: readonly string[],
) {
  const normalized = new Map(
    (rows ?? []).map((row) => [row.action_type?.trim().toLowerCase() ?? "", row]),
  );

  for (const actionType of priority) {
    const match = normalized.get(actionType);
    if (match) {
      return toNumber(match.value);
    }
  }

  return 0;
}

function buildMetaInsightsUrl({ adAccountId, startDate, endDate }: FetchMetaInsightsOptions) {
  const params = new URLSearchParams({
    level: "ad",
    fields: [
      "account_name",
      "campaign_name",
      "adset_name",
      "ad_name",
      "date_start",
      "date_stop",
      "reach",
      "impressions",
      "clicks",
      "inline_link_clicks",
      "spend",
      "ctr",
      "inline_link_click_ctr",
      "actions",
      "action_values",
    ].join(","),
    time_increment: "1",
    time_range: JSON.stringify({
      since: startDate,
      until: endDate,
    }),
    use_unified_attribution_setting: "true",
    limit: "500",
    access_token: getMetaAccessToken(),
  });

  return `https://graph.facebook.com/${getMetaApiVersion()}/${normalizeAdAccountId(adAccountId)}/insights?${params.toString()}`;
}

function formatMetaApiError(payload: MetaApiResponse) {
  const message = payload.error?.message?.trim();
  if (!message) {
    return "Falha ao consultar a API da Meta.";
  }

  return message;
}

function mapMetaInsightsRow(row: MetaInsightsRow): MetaRowPayload | null {
  const reportStart = row.date_start?.slice(0, 10) ?? "";
  if (!reportStart) {
    return null;
  }

  const clicksAll = toInteger(row.clicks);
  const linkClicks = toInteger(row.inline_link_clicks);
  const impressions = toInteger(row.impressions);
  const ctrAll = toNumber(row.ctr);
  const ctrLink =
    row.inline_link_click_ctr !== undefined
      ? toNumber(row.inline_link_click_ctr)
      : impressions > 0
        ? (linkClicks / impressions) * 100
        : 0;

  return {
    report_start: reportStart,
    report_end: row.date_stop?.slice(0, 10) ?? reportStart,
    campaign_name: row.campaign_name?.trim() ?? "",
    adset_name: row.adset_name?.trim() ?? "",
    ad_name: row.ad_name?.trim() ?? "",
    account_name: row.account_name?.trim() ?? "",
    platform: row.publisher_platform?.trim() || "meta_ads",
    placement: row.platform_position?.trim() || "all",
    device_platform: row.impression_device?.trim() || "all",
    delivery: "api",
    reach: toInteger(row.reach),
    impressions,
    clicks_all: clicksAll,
    link_clicks: linkClicks,
    spend: toNumber(row.spend),
    purchases: Math.round(pickActionValue(row.actions, PURCHASE_ACTION_PRIORITY)),
    revenue: pickActionValue(row.action_values, PURCHASE_ACTION_PRIORITY),
    ctr_all: ctrAll,
    ctr_link: ctrLink,
    add_to_cart: Math.round(pickActionValue(row.actions, ADD_TO_CART_ACTION_PRIORITY)),
  };
}

export async function fetchMetaDailyInsights({
  adAccountId,
  startDate,
  endDate,
}: FetchMetaInsightsOptions): Promise<MetaRowPayload[]> {
  const rows: MetaRowPayload[] = [];
  let nextUrl: string | null = buildMetaInsightsUrl({
    adAccountId,
    startDate,
    endDate,
  });

  while (nextUrl) {
    const response = await fetch(nextUrl, {
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
    });
    const payload = (await response.json()) as MetaApiResponse;

    if (!response.ok || payload.error) {
      throw new Error(formatMetaApiError(payload));
    }

    (payload.data ?? []).forEach((row) => {
      const mapped = mapMetaInsightsRow(row);
      if (mapped) {
        rows.push(mapped);
      }
    });

    nextUrl = payload.paging?.next ?? null;
  }

  const deduped = new Map<string, MetaRowPayload>();
  rows.forEach((row) => {
    const key = buildMetaPerformanceConflictKey({
      date: row.report_start,
      campaignName: row.campaign_name,
      adsetName: row.adset_name,
      adName: row.ad_name,
      platform: row.platform,
      placement: row.placement,
      devicePlatform: row.device_platform,
    });
    deduped.set(key, row);
  });

  return [...deduped.values()];
}

function resolveSyncWindowDays(value?: number | null) {
  if (!value || !Number.isFinite(value)) {
    return 30;
  }

  return Math.max(1, Math.min(365, Math.round(value)));
}

function resolveSyncRange(syncWindowDays?: number | null) {
  const windowDays = resolveSyncWindowDays(syncWindowDays);
  const endDate = new Date();
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - (windowDays - 1));

  return {
    startDate: startDate.toISOString().slice(0, 10),
    endDate: endDate.toISOString().slice(0, 10),
    windowDays,
  };
}

export async function syncMetaRowsForBrand(
  supabase: SupabaseClient,
  options: {
    brandId: string;
    integrationId: string;
    settings: MetaIntegrationSettings;
  },
): Promise<MetaSyncResult> {
  const { brandId, integrationId, settings } = options;
  const adAccountId = settings.adAccountId?.trim();
  if (!adAccountId) {
    throw new Error("ID da conta de anúncios da Meta não configurado para esta loja.");
  }

  await supabase
    .from("brand_integrations")
    .update({
      last_sync_status: "running",
      last_sync_error: null,
    })
    .eq("id", integrationId);

  const { startDate, endDate, windowDays } = resolveSyncRange(settings.syncWindowDays);
  const rows = await fetchMetaDailyInsights({
    adAccountId,
    startDate,
    endDate,
  });

  const result = await upsertMetaPerformanceRows(supabase, brandId, rows);

  const syncedAt = new Date().toISOString();
  await supabase
    .from("brand_integrations")
    .update({
      last_sync_at: syncedAt,
      last_sync_status: "success",
      last_sync_error: null,
      settings: {
        ...settings,
        adAccountId,
        manualFallback: settings.manualFallback ?? true,
        syncWindowDays: windowDays,
      },
    })
    .eq("id", integrationId);

  return {
    startDate,
    endDate,
    rows: rows.length,
    inserted: result.inserted,
    updated: result.updated,
    syncedAt,
  };
}
