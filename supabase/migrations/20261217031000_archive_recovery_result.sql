-- Link a successfully recovered archive request to the private gallery delivered to the customer.
alter table public.archive_retrieval_requests
  add column recovered_gallery_id uuid references public.galleries(id) on delete set null;
