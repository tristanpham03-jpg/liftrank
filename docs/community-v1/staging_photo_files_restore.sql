-- STAGING ONLY: undoes photo_privacy.sql, which never reached production. Verbatim from progress.sql and photos.sql.
create function public.can_read_progress_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    split_part(p_name, '/', 1) = auth.uid()::text
    or exists (select 1 from public.progress_photos f
               where f.path = public._progress_photo_path(p_name) and public.can_view_progress_photo(f.id, f.user_id, f.audience)))
$$;
revoke execute on function public.can_read_progress_file(text) from public, anon, authenticated;
grant execute on function public.can_read_progress_file(text) to authenticated;
drop policy progress_files_select on storage.objects;
create policy progress_files_select on storage.objects for select to authenticated
  using (bucket_id = 'progress-photos' and public.can_read_progress_file(name));

create function public.can_read_post_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    split_part(p_name, '/', 1) = auth.uid()::text
    or exists (select 1 from public.post_photos f where f.path = p_name and public.can_view_post_photos(f.post_id)))
$$;
revoke execute on function public.can_read_post_photo(text) from public, anon, authenticated;
grant execute on function public.can_read_post_photo(text) to authenticated;
drop policy post_photos_select on storage.objects;
create policy post_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'post-photos' and public.can_read_post_photo(name));

