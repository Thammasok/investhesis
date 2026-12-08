-- Portfolios v1.1: a portfolio has one currency. Idempotent; rewrites no row.
-- NULL only for portfolios made before v1.1 (the investor sets it later); no default, no backfill.
alter table app.portfolios
  add column if not exists currency text
  check (currency in ('USD','THB'));
