-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
-- SBLift Community — photo files answer only their owner; everyone else gets them through the app.
--
-- The app checks who may see a photo (row-level security on progress_photos / post_photos), reads the file itself and
-- puts the viewer's username across physique photos. While the buckets also answered viewers directly, someone could
-- ask storage for the clean original. Now they can't.
--
-- ORDER WHEN GOING LIVE: push the CODE FIRST, then apply this. The previous code reads other people's photos as the
-- viewer, so applying this first would hide them until the new code is live. The new code works before and after.
-- ════════════════════════════════════════════════════════════════════════════════════════════════════════
drop policy progress_files_select on storage.objects;
create policy progress_files_select on storage.objects for select to authenticated
  using (bucket_id = 'progress-photos' and split_part(name, '/', 1) = auth.uid()::text);

drop policy post_photos_select on storage.objects;
create policy post_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'post-photos' and split_part(name, '/', 1) = auth.uid()::text);

-- Only those two policies used these.
drop function public.can_read_progress_file(text);
drop function public.can_read_post_photo(text);
