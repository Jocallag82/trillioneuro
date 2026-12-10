import 'server-only';
import postgres from 'postgres';
import { env } from './env';

type Sql = postgres.Sql<Record<string, never>>;
const g = globalThis as unknown as { __pwSql?: Sql };

function make(): Sql {
  return postgres(env.databaseUrl, {
    max: Number(process.env.DB_POOL_MAX || 5),
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false, // compatible with transaction-mode poolers (Supavisor / PgBouncer)
    connection: { search_path: 'planwatch,extensions,public', application_name: 'planwatch' },
    onnotice: () => {},
    transform: { undefined: null },
    types: { bigint: postgres.BigInt },
  }) as unknown as Sql;
}

function client(): Sql {
  if (!g.__pwSql) g.__pwSql = make();
  return g.__pwSql;
}

export const sql: Sql = new Proxy(function () {} as unknown as Sql, {
  get(_t, prop) {
    const c = client();
    const v = (c as unknown as Record<string | symbol, unknown>)[prop];
    return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(c) : v;
  },
  apply(_t, _this, args) {
    return (client() as unknown as (...a: unknown[]) => unknown)(...args);
  },
}) as Sql;

export type Tx = postgres.TransactionSql<Record<string, never>>;
