import { PAYOUT_TIMEZONE } from "../../shared/payoutCalendar";
import type { Handler } from "@netlify/functions";
import { createSupabaseAdmin } from "./_lib/supabase";
import { requireAdmin } from "./_lib/auth";
import { getEnvBool } from "./_lib/env";
import {
  isTodayScheduledPayday,
  getTimeZoneDateString,
} from "./_lib/payoutSchedule";
import { prepareNormalPayoutBatch, type PayoutKind } from "./_lib/normalPayouts";
import { submitPreparedPayoutBatch } from "./_lib/payoutSubmission";
import { queueOwnerAlert, dispatchOwnerAlerts } from "./_lib/owner-alerts";
export const handler: Handler = async (event) => {
  if (event) {
    try { await requireAdmin(event); } catch (error: any) {
      return { statusCode: Number(error?.statusCode) || 401, body: JSON.stringify({ error: error?.message || "Unauthorized" }) };
    }
  }
  const skipped = (reason: string) => ({
    statusCode: 200,
    body: JSON.stringify({ ok: true, skipped: true, reason }),
  });
  if (
    !getEnvBool("PAYOUTS_SCHEDULED_ENABLED") ||
    !getEnvBool("PAYOUTS_AUTO_APPROVE") ||
    !getEnvBool("PAYOUTS_ENABLED") ||
    getEnvBool("PAYOUTS_PAUSED")
  )
    return skipped("Automatic payouts disabled or paused");
  const db = createSupabaseAdmin();
  try {
    const { error: ee } = await db.rpc("expire_unsubmitted_payout_batches");
    if (ee) throw ee;
    const now = new Date();
    const payoutDate = getTimeZoneDateString(now, PAYOUT_TIMEZONE);
    const kinds: PayoutKind[] = isTodayScheduledPayday(now, PAYOUT_TIMEZONE)
      ? ["service_provider", "scheduled"]
      : ["service_provider"];
    const results = [];
    for (const kind of kinds) {
      const { data: prior, error } = await db
        .from("payout_batches")
        .select("id")
        .eq("payout_date", payoutDate)
        .eq("payout_kind", kind)
        .in("status", ["PREPARED", "CREATED"])
        .order("created_at")
        .limit(1);
      if (error) throw error;
      const prepared = prior?.length ? { batch_id: prior[0].id } :
        await prepareNormalPayoutBatch(db, { payoutDate, kind });
      const submitted = prepared.batch_id ? await submitPreparedPayoutBatch(db, prepared.batch_id) : null;
      results.push({ kind, status: submitted?.statusCode ?? 200, result: submitted ? JSON.parse(submitted.body) : prepared });
    }
    return {
      statusCode: results.some(result => result.status >= 400) ? 502 : 200,
      body: JSON.stringify({ results }),
    };
  } catch (e) {
    await queueOwnerAlert(
      db,
      "payout-run-error:" + new Date().toISOString().slice(0, 13),
      { title: "Automatic payout job needs review", description: String(e) },
    );
    await dispatchOwnerAlerts(db);
    throw e;
  }
};
export default handler;
