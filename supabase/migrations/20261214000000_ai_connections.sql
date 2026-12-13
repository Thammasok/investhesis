-- AI providers v1.0: one saved connection per investor and provider; the API key is sealed (AES-256-GCM) by the API.
create table app.ai_connections (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null,
  provider        text not null check (provider in ('anthropic', 'openai', 'gemini')),
  model           text not null check (model ~ '^[A-Za-z0-9._:/-]{1,100}$'),
  key_ciphertext  bytea not null,
  key_nonce       bytea not null check (octet_length(key_nonce) = 12),
  key_version     smallint not null default 1,
  key_hint        text not null check (char_length(key_hint) = 4),
  is_active       boolean not null default false,
  check_status    text check (check_status in ('connected', 'model_not_found', 'key_refused', 'rate_limited', 'unavailable')),
  checked_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, provider),
  check ((check_status is null) = (checked_at is null))
);

-- At most one active connection per investor; deleting the active row leaves none active.
create unique index ai_connections_one_active on app.ai_connections (user_id) where is_active;

-- No policies: deny by default for anything but the owner role the API connects as.
alter table app.ai_connections enable row level security;
