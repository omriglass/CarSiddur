-- REQ item 258 (j) (owner 2026-12-08): filing straight from the chat card. A per-department admin switch, off by
-- default: on, the draft card's main button sends the request through the regular form (opened already filled in and
-- submitted at once; the form shows only when it needs the member), and "פתיחה בטופס" opens it as today. Read by
-- every member of the department through the existing `department_settings_select` policy; written like the other
-- settings (`department_settings_update`).
alter table public.department_settings add column ask_direct_send boolean not null default false;

comment on column public.department_settings.ask_direct_send is
  'REQ item 258 (j): the chat card''s main button sends the request through the regular form at once (off = the card opens the form, as before).';
