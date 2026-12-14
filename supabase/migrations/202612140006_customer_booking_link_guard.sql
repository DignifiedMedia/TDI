-- Permit customers to link an owned booking to their support thread without
-- granting them control over assignment, priority, handoff or resolution.
create policy conversations_customer_link_booking
  on public.conversations for update to authenticated
  using (client_id=auth.uid() and brand='studio')
  with check (client_id=auth.uid() and brand='studio');

create or replace function public.guard_studio_conversation_customer_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and auth.uid() is not null
     and old.client_id = auth.uid()
     and not exists (
       select 1 from public.staff_memberships sm
       where sm.user_id=auth.uid() and sm.brand='studio'
         and sm.role in ('owner','manager','support_agent','photographer','editor')
     ) then
    if new.client_id is distinct from old.client_id
       or new.brand is distinct from old.brand
       or new.assigned_staff is distinct from old.assigned_staff
       or new.human_handoff is distinct from old.human_handoff
       or new.status is distinct from old.status
       or new.priority is distinct from old.priority
       or new.last_message_at is distinct from old.last_message_at
       or new.created_at is distinct from old.created_at then
      raise exception 'Customers may only link their own booking to a support conversation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists studio_conversation_customer_update_guard on public.conversations;
create trigger studio_conversation_customer_update_guard
before update on public.conversations
for each row execute function public.guard_studio_conversation_customer_update();
