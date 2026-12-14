-- Customer support chat for Dignified Media.
-- Adds staff-side access without exposing conversations across brands or private customer data.

alter table public.conversations
  add column if not exists subject text not null default 'Studio enquiry',
  add column if not exists booking_id uuid references public.bookings(id) on delete set null,
  add column if not exists status text not null default 'open'
    check (status in ('open','waiting_customer','waiting_staff','resolved')),
  add column if not exists priority text not null default 'normal'
    check (priority in ('low','normal','high','urgent')),
  add column if not exists last_message_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create index if not exists conversations_studio_inbox_idx
  on public.conversations(status, priority, last_message_at desc)
  where brand = 'studio';

create index if not exists conversations_assigned_staff_idx
  on public.conversations(assigned_staff, status, last_message_at desc);

-- Customers can only attach their own studio booking to their own conversation.
create policy conversations_customer_booking_guard
  on public.conversations for insert to authenticated
  with check (
    client_id = auth.uid()
    and brand = 'studio'
    and (
      booking_id is null
      or exists (
        select 1 from public.bookings b
        where b.id = booking_id
          and b.client_id = auth.uid()
          and b.brand = 'studio'
      )
    )
  );

-- Support staff can see studio conversations; photographers/editors see only assigned work.
create policy conversations_studio_staff_read
  on public.conversations for select to authenticated
  using (
    brand = 'studio'
    and exists (
      select 1 from public.staff_memberships sm
      where sm.user_id = auth.uid()
        and sm.brand = 'studio'
        and (
          sm.role in ('owner','manager','support_agent')
          or (sm.role in ('photographer','editor') and assigned_staff = auth.uid())
        )
    )
  );

-- Owner/manager/support can assign and manage the inbox; assigned creative staff
-- can update only conversation status for their own assigned conversations at UI level.
create policy conversations_studio_staff_update
  on public.conversations for update to authenticated
  using (
    brand = 'studio'
    and exists (
      select 1 from public.staff_memberships sm
      where sm.user_id = auth.uid()
        and sm.brand = 'studio'
        and (
          sm.role in ('owner','manager','support_agent')
          or (sm.role in ('photographer','editor') and assigned_staff = auth.uid())
        )
    )
  )
  with check (
    brand = 'studio'
    and exists (
      select 1 from public.staff_memberships sm
      where sm.user_id = auth.uid()
        and sm.brand = 'studio'
        and (
          sm.role in ('owner','manager','support_agent')
          or (sm.role in ('photographer','editor') and assigned_staff = auth.uid())
        )
    )
  );

-- Staff can read messages only inside conversations they are authorized to see.
create policy messages_studio_staff_read
  on public.messages for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      join public.staff_memberships sm
        on sm.user_id = auth.uid()
       and sm.brand = 'studio'
      where c.id = conversation_id
        and c.brand = 'studio'
        and (
          sm.role in ('owner','manager','support_agent')
          or (sm.role in ('photographer','editor') and c.assigned_staff = auth.uid())
        )
    )
  );

-- Staff replies are authored by the signed-in staff member, never impersonated.
create policy messages_studio_staff_reply
  on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      join public.staff_memberships sm
        on sm.user_id = auth.uid()
       and sm.brand = 'studio'
      where c.id = conversation_id
        and c.brand = 'studio'
        and (
          sm.role in ('owner','manager','support_agent')
          or (sm.role in ('photographer','editor') and c.assigned_staff = auth.uid())
        )
    )
  );

-- Update the inbox ordering whenever a message is sent.
create or replace function public.touch_studio_conversation_from_message()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.conversations
     set last_message_at = new.created_at,
         updated_at = now(),
         status = case
           when exists (
             select 1 from public.staff_memberships sm
             where sm.user_id = new.sender_id
               and sm.brand = 'studio'
           ) then 'waiting_customer'
           else 'waiting_staff'
         end
   where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists studio_message_touch_conversation on public.messages;
create trigger studio_message_touch_conversation
after insert on public.messages
for each row execute function public.touch_studio_conversation_from_message();

comment on table public.conversations is
  'Dignified Media customer support threads. Staff access is brand- and assignment-scoped by RLS.';
comment on table public.messages is
  'Customer and staff chat messages. Staff replies must use the authenticated staff sender id.';
