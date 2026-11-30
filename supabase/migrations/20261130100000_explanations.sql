-- Explanations and classified roles. The tables already existed with only an
-- organization id, so nothing stored in them is an explanation. Clear those
-- rows before the columns that an explanation actually needs become required.

delete from public.explanations;
delete from public.file_roles;

alter table public.explanations
  add column analysis_id bigint not null,
  add column subject_kind text not null,
  add column subject_path text not null,
  add column model text not null,
  add column prompt_id text not null,
  add column locale text not null,
  add column content_hash text not null,
  add column body text not null,
  add constraint explanations_analysis_organization_fkey
    foreign key (analysis_id, organization_id)
    references public.analyses (id, organization_id)
    on delete cascade,
  add constraint explanations_kind_known check (subject_kind in ('file', 'folder')),
  add constraint explanations_locale_known check (locale in ('en', 'zh')),
  add constraint explanations_body_present check (length(trim(body)) > 0),
  add constraint explanations_hash_present check (length(trim(content_hash)) > 0);

-- Model and prompt are part of the key, so pinning a new model leaves the
-- previous rows in place instead of overwriting them.
create unique index explanations_cache_key
  on public.explanations (
    analysis_id,
    subject_kind,
    subject_path,
    model,
    prompt_id,
    locale
  );

create index explanations_analysis_id_idx on public.explanations (analysis_id);

create policy explanations_insert_own_organization
on public.explanations
for insert
to authenticated
with check (organization_id = (select public.requesting_organization_id()));

create policy explanations_update_own_organization
on public.explanations
for update
to authenticated
using (organization_id = (select public.requesting_organization_id()))
with check (organization_id = (select public.requesting_organization_id()));

create policy explanations_delete_own_organization
on public.explanations
for delete
to authenticated
using (organization_id = (select public.requesting_organization_id()));

grant insert, update, delete on table public.explanations to authenticated;

alter table public.file_roles
  add column analysis_id bigint not null,
  add column path text not null,
  add column model text not null,
  add column prompt_id text not null,
  add column content_hash text not null,
  add column role text not null,
  add constraint file_roles_analysis_organization_fkey
    foreign key (analysis_id, organization_id)
    references public.analyses (id, organization_id)
    on delete cascade,
  add constraint file_roles_role_known check (
    role in ('service', 'repository', 'model', 'util', 'config', 'component', 'hook')
  ),
  add constraint file_roles_hash_present check (length(trim(content_hash)) > 0);

create unique index file_roles_cache_key
  on public.file_roles (analysis_id, path, model, prompt_id);

create index file_roles_analysis_id_idx on public.file_roles (analysis_id);

create policy file_roles_insert_own_organization
on public.file_roles
for insert
to authenticated
with check (organization_id = (select public.requesting_organization_id()));

create policy file_roles_update_own_organization
on public.file_roles
for update
to authenticated
using (organization_id = (select public.requesting_organization_id()))
with check (organization_id = (select public.requesting_organization_id()));

create policy file_roles_delete_own_organization
on public.file_roles
for delete
to authenticated
using (organization_id = (select public.requesting_organization_id()));

grant insert, update, delete on table public.file_roles to authenticated;
