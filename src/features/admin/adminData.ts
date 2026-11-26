/**
 * The moderation queue's data (legal sprint A3). Server: docs/ui-migration/db/migrations/2026-11-27_moderation_admin.sql.
 * Only people in `apex_admins` (filled by the owner in the SQL editor) can read the queue or act; the server checks
 * that on every call, the app only uses `apex_is_admin()` to decide whether to show the Settings row.
 */
import { useEffect, useState } from 'react';
import { isValidUuid, supabase } from '../../lib/supabase';

export type QueueStatus = 'open' | 'actioned' | 'dismissed';
export type AdminAction = 'hide' | 'restore' | 'dismiss' | 'warn' | 'suspend' | 'ban';

export interface QueueItem {
  reportId: string;
  createdAt: string;
  status: QueueStatus;
  targetType: 'post' | 'comment' | 'user' | 'message' | 'spot';
  targetId: string;
  reasonCode: string;
  details: string | null;
  reporterName: string | null;
  targetUserId: string | null;
  targetUsername: string | null;
  reportsOnTarget: number;
  preview: string | null;
  mediaUrl: string | null;
  hidden: boolean;
  restriction: 'warn' | 'suspend' | 'ban' | null;
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : null);

export function toQueueItem(r: Row): QueueItem {
  return {
    reportId: String(r.report_id),
    createdAt: String(r.created_at),
    status: (str(r.status) ?? 'open') as QueueStatus,
    targetType: (str(r.target_type) ?? 'post') as QueueItem['targetType'],
    targetId: String(r.target_id),
    reasonCode: str(r.reason_code) ?? 'other',
    details: str(r.details),
    reporterName: str(r.reporter_name),
    targetUserId: str(r.target_user_id),
    targetUsername: str(r.target_username),
    reportsOnTarget: Number(r.reports_on_target ?? 0),
    preview: str(r.preview),
    mediaUrl: str(r.media_url),
    hidden: r.hidden === true,
    restriction: (str(r.restriction) as QueueItem['restriction']) ?? null,
  };
}

/** Whether the signed-in person is an admin (false for guests, on errors, and before the migration exists). */
export function useIsAdmin(userId: string | undefined): boolean {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let alive = true;
    setAdmin(false);
    if (!isValidUuid(userId)) return;
    supabase.rpc('apex_is_admin').then(
      ({ data, error }) => alive && setAdmin(!error && data === true),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [userId]);
  return admin;
}

export async function listReports(status: QueueStatus): Promise<QueueItem[]> {
  const { data, error } = await supabase.rpc('admin_list_reports', { p_status: status, p_limit: 200 });
  if (error) throw error;
  return ((data as Row[] | null) ?? []).map(toQueueItem);
}

export async function actOnReport(reportId: string, action: AdminAction, note?: string, days?: number): Promise<void> {
  const { error } = await supabase.rpc('admin_act', {
    p_report_id: reportId,
    p_action: action,
    p_note: note?.trim() || null,
    p_days: days ?? null,
  });
  if (error) throw error;
}

export async function liftRestriction(userId: string, note?: string): Promise<void> {
  const { error } = await supabase.rpc('admin_lift_restriction', { p_user: userId, p_note: note?.trim() || null });
  if (error) throw error;
}
