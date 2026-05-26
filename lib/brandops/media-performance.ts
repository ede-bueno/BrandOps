import type { SupabaseClient } from "@supabase/supabase-js";
import type { MetaRowPayload } from "@/lib/brandops/canonical-ingest";

type ExistingMediaRow = {
  date: string;
  campaign_name: string;
  adset_name: string;
  ad_name: string;
  platform: string | null;
  placement: string | null;
  device_platform: string | null;
  is_ignored: boolean | null;
  ignore_reason: string | null;
  ignored_by: string | null;
  ignored_at: string | null;
  sanitization_status: "PENDING" | "KEPT" | "IGNORED" | null;
  sanitization_note: string | null;
  sanitized_at: string | null;
  sanitized_by: string | null;
};

function chunkRows<T>(rows: T[], size = 200) {
  const chunks: T[][] = [];
  for (let index = 0; index < rows.length; index += size) {
    chunks.push(rows.slice(index, index + size));
  }
  return chunks;
}

function normalizeMediaDimension(value: string | null | undefined, fallback: string) {
  const normalized = value?.trim();
  return normalized ? normalized : fallback;
}

export function buildMetaPerformanceConflictKey(input: {
  date: string;
  campaignName?: string | null;
  adsetName?: string | null;
  adName?: string | null;
  platform?: string | null;
  placement?: string | null;
  devicePlatform?: string | null;
}) {
  return [
    input.date ?? "",
    input.campaignName ?? "",
    input.adsetName ?? "",
    input.adName ?? "",
    normalizeMediaDimension(input.platform, "meta_ads"),
    normalizeMediaDimension(input.placement, "all"),
    normalizeMediaDimension(input.devicePlatform, "all"),
  ].join("::");
}

export function buildMetaRowHash(brandId: string, row: MetaRowPayload) {
  return [
    brandId,
    buildMetaPerformanceConflictKey({
      date: row.report_start,
      campaignName: row.campaign_name,
      adsetName: row.adset_name,
      adName: row.ad_name,
      platform: row.platform,
      placement: row.placement,
      devicePlatform: row.device_platform,
    }),
  ].join("|");
}

export async function upsertMetaPerformanceRows(
  supabase: SupabaseClient,
  brandId: string,
  rows: MetaRowPayload[],
) {
  if (!rows.length) {
    return {
      inserted: 0,
      updated: 0,
    };
  }

  const dedupedRows = new Map<string, MetaRowPayload>();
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
    dedupedRows.set(key, row);
  });

  const normalizedRows = [...dedupedRows.values()].map((row) => ({
    ...row,
    platform: normalizeMediaDimension(row.platform, "meta_ads"),
    placement: normalizeMediaDimension(row.placement, "all"),
    device_platform: normalizeMediaDimension(row.device_platform, "all"),
    row_hash: buildMetaRowHash(brandId, row),
  }));

  const existingRows: ExistingMediaRow[] = [];
  const reportDates = [...new Set(normalizedRows.map((row) => row.report_start))];
  for (const chunk of chunkRows(reportDates, 90)) {
    const { data, error } = await supabase
      .from("media_performance")
      .select(
        "date, campaign_name, adset_name, ad_name, platform, placement, device_platform, is_ignored, ignore_reason, ignored_by, ignored_at, sanitization_status, sanitization_note, sanitized_at, sanitized_by",
      )
      .eq("brand_id", brandId)
      .in("date", chunk);

    if (error) {
      throw error;
    }

    existingRows.push(...((data ?? []) as ExistingMediaRow[]));
  }

  const existingMap = new Map(
    existingRows.map((row) => [
      buildMetaPerformanceConflictKey({
        date: row.date,
        campaignName: row.campaign_name,
        adsetName: row.adset_name,
        adName: row.ad_name,
        platform: row.platform,
        placement: row.placement,
        devicePlatform: row.device_platform,
      }),
      row,
    ]),
  );

  const payload = normalizedRows.map((row) => {
    const existing = existingMap.get(
      buildMetaPerformanceConflictKey({
        date: row.report_start,
        campaignName: row.campaign_name,
        adsetName: row.adset_name,
        adName: row.ad_name,
        platform: row.platform,
        placement: row.placement,
        devicePlatform: row.device_platform,
      }),
    );

    return {
      brand_id: brandId,
      date: row.report_start,
      report_start: row.report_start,
      report_end: row.report_end,
      campaign_name: row.campaign_name ?? "",
      adset_name: row.adset_name ?? "",
      ad_name: row.ad_name ?? "",
      account_name: row.account_name ?? null,
      platform: row.platform,
      placement: row.placement,
      device_platform: row.device_platform,
      delivery: row.delivery ?? "api",
      reach: row.reach ?? 0,
      impressions: row.impressions,
      clicks: row.link_clicks ?? row.clicks_all,
      clicks_all: row.clicks_all,
      link_clicks: row.link_clicks,
      spend: row.spend,
      purchases: row.purchases,
      conversion_value: row.revenue ?? 0,
      ctr_all: row.ctr_all ?? 0,
      ctr_link: row.ctr_link ?? 0,
      add_to_cart: row.add_to_cart ?? 0,
      currency: "BRL",
      row_hash: row.row_hash,
      is_ignored: existing?.is_ignored ?? false,
      ignore_reason: existing?.ignore_reason ?? null,
      ignored_by: existing?.ignored_by ?? null,
      ignored_at: existing?.ignored_at ?? null,
      sanitization_status: existing?.sanitization_status ?? "PENDING",
      sanitization_note: existing?.sanitization_note ?? null,
      sanitized_at: existing?.sanitized_at ?? null,
      sanitized_by: existing?.sanitized_by ?? null,
    };
  });

  for (const chunk of chunkRows(payload)) {
    const { error } = await supabase
      .from("media_performance")
      .upsert(chunk, {
        onConflict:
          "brand_id,date,campaign_name,adset_name,ad_name,platform,placement,device_platform",
      });

    if (error) {
      throw error;
    }
  }

  let inserted = 0;
  let updated = 0;
  normalizedRows.forEach((row) => {
    const key = buildMetaPerformanceConflictKey({
      date: row.report_start,
      campaignName: row.campaign_name,
      adsetName: row.adset_name,
      adName: row.ad_name,
      platform: row.platform,
      placement: row.placement,
      devicePlatform: row.device_platform,
    });

    if (existingMap.has(key)) {
      updated += 1;
    } else {
      inserted += 1;
    }
  });

  return {
    inserted,
    updated,
  };
}
