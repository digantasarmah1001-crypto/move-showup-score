-- The team can remove any person's photos (when deleting an account). Storage only, so kept apart from 0012.
create policy "photos: the team lists any folder" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_team());
create policy "photos: the team deletes any photo" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.is_team());
