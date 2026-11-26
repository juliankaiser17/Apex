-- Apex: Chat could never start (live check 2026-11-26, DECISIONS D40). get_or_create_direct_conversation() called
-- uuid_generate_v4(), which lives in the `extensions` schema; the function's search_path is public, pg_temp, so the
-- call failed ("function uuid_generate_v4() does not exist") and no conversation could ever be created (0 messages
-- live). Only change: gen_random_uuid() (built into Postgres 13+). Everything else is the live definition, unchanged.
-- The owner applies this in the SQL editor. Rollback: 2026-11-26_chat_conversation_fix_rollback.sql.
create or replace function public.get_or_create_direct_conversation(p_recipient_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_conv_id uuid;
  v_recipient_exists boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if p_recipient_id is null or v_user_id = p_recipient_id then
    raise exception 'Invalid conversation peer: Cannot message yourself or null recipient.';
  end if;

  select exists(select 1 from profiles where id = p_recipient_id) into v_recipient_exists;
  if not v_recipient_exists then
    raise exception 'Recipient profile does not exist.';
  end if;

  -- one conversation per pair, even under concurrency
  perform pg_advisory_xact_lock(
    hashtext('apex_conv_' || least(v_user_id::text, p_recipient_id::text) || '_' || greatest(v_user_id::text, p_recipient_id::text))
  );

  select cm1.conversation_id into v_conv_id
  from conversation_members cm1
  join conversation_members cm2 on cm1.conversation_id = cm2.conversation_id
  where cm1.user_id = v_user_id
    and cm2.user_id = p_recipient_id
    and (select count(*) from conversation_members cm3 where cm3.conversation_id = cm1.conversation_id) = 2
  limit 1;

  if v_conv_id is null then
    insert into conversations (id, created_at, updated_at)
    values (gen_random_uuid(), timezone('utc'::text, now()), timezone('utc'::text, now()))
    returning id into v_conv_id;

    insert into conversation_members (conversation_id, user_id, joined_at)
    values
      (v_conv_id, v_user_id, timezone('utc'::text, now())),
      (v_conv_id, p_recipient_id, timezone('utc'::text, now()));
  end if;

  return jsonb_build_object('success', true, 'conversation_id', v_conv_id);
end;
$function$;

-- "Seen" could never be set: row security lets only the SENDER update a message, so the receiver's read mark was
-- refused (live check: 0 rows). Opening the policy would also let the receiver edit the text, so instead: a function
-- that sets only read_at, only on the caller's unread incoming messages, only in a conversation the caller is in.
create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
  v_n integer;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if not exists (select 1 from conversation_members m where m.conversation_id = p_conversation_id and m.user_id = v_uid) then
    return 0;
  end if;
  update messages set read_at = now()
   where conversation_id = p_conversation_id and sender_id <> v_uid and read_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
