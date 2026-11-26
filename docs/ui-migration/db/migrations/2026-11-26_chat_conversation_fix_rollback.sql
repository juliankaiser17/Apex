-- Apex: undo 2026-11-26_chat_conversation_fix.sql — puts back uuid_generate_v4() (which makes Chat fail again).
-- Only useful if the fix itself caused a problem.
drop function if exists public.mark_conversation_read(uuid);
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
    values (uuid_generate_v4(), timezone('utc'::text, now()), timezone('utc'::text, now()))
    returning id into v_conv_id;
    insert into conversation_members (conversation_id, user_id, joined_at)
    values
      (v_conv_id, v_user_id, timezone('utc'::text, now())),
      (v_conv_id, p_recipient_id, timezone('utc'::text, now()));
  end if;
  return jsonb_build_object('success', true, 'conversation_id', v_conv_id);
end;
$function$;
