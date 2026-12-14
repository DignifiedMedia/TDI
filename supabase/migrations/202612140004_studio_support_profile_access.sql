-- Let authorized studio support staff see the minimum customer profile fields
-- needed to identify a conversation. This does not grant access to unrelated profiles.
create policy profiles_studio_support_read
  on public.profiles for select to authenticated
  using (
    exists (
      select 1
      from public.conversations c
      join public.staff_memberships sm
        on sm.user_id = auth.uid()
       and sm.brand = 'studio'
      where c.client_id = profiles.id
        and c.brand = 'studio'
        and (
          sm.role in ('owner','manager','support_agent')
          or (sm.role in ('photographer','editor') and c.assigned_staff = auth.uid())
        )
    )
  );
