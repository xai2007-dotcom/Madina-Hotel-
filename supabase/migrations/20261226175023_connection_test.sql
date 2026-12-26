-- A one-row table to prove the app can read from this project.
create table public.todos (
  id bigint generated always as identity primary key,
  title text not null
);

alter table public.todos enable row level security;

create policy "Anyone can read todos" on public.todos
  for select to anon, authenticated using (true);

grant select on public.todos to anon;

insert into public.todos (title) values ('Madina Hotel is connected');
