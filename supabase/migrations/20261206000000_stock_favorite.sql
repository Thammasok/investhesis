-- Favorite stocks v1.0: a star flag on the stock itself (ADR-001).
-- Every existing stock starts unstarred; no other column changes.
alter table app.stocks
  add column favorite boolean not null default false;
