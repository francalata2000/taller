create table if not exists dudas (
  id serial primary key,
  user_id int not null references users(id) on delete cascade,
  clase text not null,
  titulo text not null,
  detalle text not null,
  resuelta boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists duda_respuestas (
  id serial primary key,
  duda_id int not null references dudas(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  parent_id int references duda_respuestas(id) on delete cascade,
  cuerpo text not null,
  es_solucion boolean not null default false,
  created_at timestamptz not null default now()
);

alter table duda_respuestas
  add column if not exists parent_id int references duda_respuestas(id) on delete cascade;

create index if not exists idx_dudas_created_at on dudas (created_at desc, id desc);
create index if not exists idx_duda_respuestas_duda_id on duda_respuestas (duda_id, created_at asc, id asc);
create index if not exists idx_duda_respuestas_parent_id on duda_respuestas (parent_id);
