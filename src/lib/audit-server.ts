import { logServerError } from "@/lib/server-log";
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function writeAuditLog(
  client: SupabaseClient,
  entry: {
    actorId: string | null;
    action: string;
    targetUserId: string;
    resource: string;
  },
): Promise<void> {
  await writeAuditLogs(client, [entry]);
}

export async function writeAuditLogs(
  client: SupabaseClient,
  entries: Array<{
    actorId: string | null;
    action: string;
    targetUserId: string;
    resource: string;
  }>,
): Promise<void> {
  if (!entries.length) return;
  const { error } = await client.from("audit_logs").insert(entries.map((entry) => ({
    actor_id: entry.actorId,
    action: entry.action,
    target_user_id: entry.targetUserId,
    resource: entry.resource,
  })));
  if (error) {
    logServerError("Audit log insert failed", error);
    throw new Error("Unable to record medical-data access.");
  }
}
