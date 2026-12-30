-- CurbCheck in four tables. One investigation is a run. A run is a list of steps.

create extension if not exists vector;

-- One investigation. `ledger` is everything the agent currently knows (see lib/ledger.ts).
create table if not exists runs (
  id          text primary key,                         -- random; also the public replay URL
  kind        text not null default 'check',            -- check | scam (the "Try to Scam My Agent" tab)
  status      text not null default 'ready',            -- ready | waiting_human | waiting_seller | done | halted | failed
  ledger      jsonb not null default '{}',
  ip_hash     text,                                     -- rate limiting only; salted, never shown
  lease_until timestamptz,                              -- a worker holds the run until then; if it dies, the lease lapses
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists runs_queue on runs (updated_at) where status = 'ready';

-- One thing the agent did, and one trace span. Finished steps never run again.
create table if not exists steps (
  run_id     text not null references runs(id) on delete cascade,
  seq        int  not null,
  name       text not null,                             -- read_listing, decide, decode_vin, search_complaints, ...
  tier       int  not null default 0,                   -- 0 reads, 1 drafts, 2 acts (needs a human)
  status     text not null default 'running',           -- running | locked | done | refused | error
  attempt    int  not null default 1,                   -- >1 means a worker died here and another picked it up
  input      jsonb,
  output     jsonb,
  model      text,
  tokens_in  int not null default 0,
  tokens_out int not null default 0,
  cost_usd   numeric(12,6) not null default 0,
  started_at timestamptz not null default clock_timestamp(),
  ended_at   timestamptz,
  primary key (run_id, seq)
);
create index if not exists steps_spend on steps (started_at) where cost_usd > 0;

-- The outside world, mocked. The unique key is what stops a retry from acting twice.
create table if not exists outbox (
  idempotency_key text primary key,                     -- run_id:seq
  run_id     text not null references runs(id) on delete cascade,
  action     text not null,                             -- send_seller_message | confirm_deposit
  payload    jsonb not null,
  created_at timestamptz not null default clock_timestamp()
);

-- NHTSA owner complaints, one row per complaint (the file has one row per component).
create table if not exists complaints (
  id        int primary key,                            -- NHTSA's ODI number
  make      text not null,
  model     text not null,
  year      smallint not null,
  component text not null,                              -- several are joined with " | "
  miles     int,                                        -- null when the owner gave none (most do not)
  received  date not null,
  crash     boolean not null,
  fire      boolean not null,
  body      text not null,
  vec       halfvec(256),                               -- exact vector, for the second stage
  bits      bit(256)                                    -- its signs, for the first stage
);
create index if not exists complaints_car on complaints (make, model, year);
alter table complaints set (toast_tuple_target = 256);        -- compress the text; saves about a tenth
