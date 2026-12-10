import 'server-only';
import { cache } from 'react';
import { sql } from './db';

export type PlanCode = 'free' | 'pro' | 'business';
export type Plan = {
  code: PlanCode; name: string; price_month_cents: number; price_year_cents: number;
  max_alerts: number; max_tracked: number; max_recipients: number;
  daily_digest: boolean; csv_export: boolean; radius_alerts: boolean; sort: number;
};

export const getPlans = cache(async (): Promise<Plan[]> =>
  sql<Plan[]>`select code, name, price_month_cents, price_year_cents, max_alerts, max_tracked, max_recipients,
                     daily_digest, csv_export, radius_alerts, sort from plans order by sort`);

export async function getPlan(code: string): Promise<Plan> {
  const plans = await getPlans();
  return plans.find((p) => p.code === code) ?? plans.find((p) => p.code === 'free')!;
}

export type Usage = { alerts: number; tracked: number };
export async function usageFor(userId: string): Promise<Usage> {
  const [r] = await sql<{ alerts: number; tracked: number }[]>`
    select (select count(*)::int from alerts where user_id = ${userId}) alerts,
           (select count(*)::int from tracked_applications where user_id = ${userId}) tracked`;
  return r;
}
