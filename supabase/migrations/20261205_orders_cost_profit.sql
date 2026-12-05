alter table public.orders
  add column if not exists cost double precision,
  add column if not exists profit double precision,
  add column if not exists payout double precision;

comment on column public.orders.cost is 'Coût réel FCFA. Théorique à la création, modifiable dans l''admin.';
comment on column public.orders.profit is 'Bénéfice FCFA = total - cost.';
