create table if not exists users (
  id text primary key, name text not null, title text not null,
  role text not null check (role in ('assistant','underwriter','compliance')),
  authority double precision not null default 0, senior boolean not null default false, chief boolean not null default false
);
create table if not exists submissions (
  id text primary key, sample_key text, insured text not null, broker text not null, contact text not null, email text not null,
  subject text not null, received_at timestamptz not null default now(),
  status text not null check (status in ('reading','check','broker','underwriter','referred','quoted','declined')),
  assigned_to text references users(id), policy_ref text, first_response_at timestamptz, current_run text
);
create table if not exists documents (
  id text primary key, submission_id text not null references submissions(id), name text not null, kind text not null check (kind in ('email','pdf','sheet')),
  sha256 text not null, bytes bytea not null, pages jsonb not null, added_at timestamptz not null default now(), seq serial
);
create table if not exists runs (
  id text primary key, submission_id text not null references submissions(id), kind text not null check (kind in ('full','recheck')),
  facts_run text not null, stage text not null, status text not null check (status in ('running','done','failed')),
  lease_until timestamptz, error text, model text not null, guide_version text not null, prompt_hash text not null,
  usage jsonb not null default '{}', started_by text not null, started_at timestamptz not null default now(), finished_at timestamptz
);
create table if not exists facts (
  run_id text not null references runs(id), id text not null, kind text not null check (kind in ('field','location','losses','claim')),
  key text, data jsonb not null, doc_id text not null references documents(id), locator text not null, quote text not null, verified boolean not null,
  primary key (run_id, id)
);
create table if not exists corrections (
  id serial primary key, run_id text not null, fact_id text not null, field text not null, old_value jsonb, new_value jsonb,
  reason text not null, user_id text not null references users(id), at timestamptz not null default now()
);
create table if not exists issues (
  run_id text not null references runs(id), id text not null, kind text not null check (kind in ('conflict','concern')),
  title text not null, detail text not null, refs jsonb not null default '[]', primary key (run_id, id)
);
create table if not exists checks (
  run_id text not null references runs(id), rule_id text not null, method text not null, result text not null check (result in ('pass','ask','refer','decline')),
  explanation text not null, refs jsonb not null default '[]', primary key (run_id, rule_id)
);
create table if not exists recommendations (
  run_id text primary key references runs(id), submission_id text not null, action text not null check (action in ('quote','decline','refer','ask')),
  headline text not null, reasons jsonb not null, questions jsonb not null, terms jsonb not null, message text, at timestamptz not null default now()
);
create table if not exists steps (
  id bigserial primary key, run_id text not null references runs(id), agent text not null, kind text not null, summary text not null,
  input jsonb, output text, at timestamptz not null default now()
);
create table if not exists decisions (
  id serial primary key, submission_id text not null references submissions(id), run_id text not null, user_id text not null references users(id),
  action text not null check (action in ('quote','decline','refer')), reason text not null, recommended text not null, difference text,
  referred_to text references users(id), at timestamptz not null default now()
);
create table if not exists messages (
  id serial primary key, submission_id text not null references submissions(id), to_email text not null, subject text not null, body text not null,
  user_id text not null references users(id), at timestamptz not null default now()
);
-- The permanent record. Each entry carries the hash of the one before it.
create table if not exists events (
  submission_id text not null references submissions(id), seq int not null, at timestamptz not null, actor_kind text not null check (actor_kind in ('person','agent','system','broker')),
  actor text not null, type text not null, text text not null, detail jsonb not null, prev_hash text not null, hash text not null,
  primary key (submission_id, seq)
);
-- Stand-in for Tarnfield's policy system.
create table if not exists policy_accounts (
  ref text primary key, insured text not null, tax_id text, broker text not null, submitted_on date not null, status text not null
);
create or replace function refuse_change() returns trigger language plpgsql as $$ begin raise exception 'This record is permanent and cannot be changed'; end $$;
create or replace trigger events_permanent before update or delete on events for each row execute function refuse_change();
create or replace trigger decisions_permanent before update or delete on decisions for each row execute function refuse_change();
create or replace trigger corrections_permanent before update or delete on corrections for each row execute function refuse_change();
create or replace trigger messages_permanent before update or delete on messages for each row execute function refuse_change();
-- A decision can only belong to an underwriter, whatever the application code does.
create or replace function person_decides() returns trigger language plpgsql as $$ begin
  if not exists (select 1 from users where id = new.user_id and role = 'underwriter') then raise exception 'Only an underwriter can record a decision'; end if; return new; end $$;
create or replace trigger decisions_by_underwriters before insert on decisions for each row execute function person_decides();
