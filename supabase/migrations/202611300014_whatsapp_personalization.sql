alter table public.whatsapp_templates add column provider_language text
  check (provider_language ~ '^(en|ta)(_[A-Z]{2})?$' and split_part(provider_language,'_',1) = locale);
grant insert (provider_language) on public.whatsapp_templates to authenticated;

alter function public.prepare_whatsapp_delivery(uuid,uuid) rename to prepare_whatsapp_delivery_base;
revoke all on function public.prepare_whatsapp_delivery_base(uuid,uuid) from public,anon,authenticated,service_role;
alter function public.prepare_whatsapp_delivery_base(uuid,uuid) set schema automation;

create function public.prepare_whatsapp_delivery(p_job uuid,p_lease uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_payload jsonb;
  v_metadata record;
  v_text text;
  v_amount text;
begin
  v_payload := automation.prepare_whatsapp_delivery_base(p_job,p_lease);
  if v_payload is null then return null; end if;

  select w.network_name,w.operator_name,c.display_name,t.provider_language,
    s.outstanding_paise
  into strict v_metadata
  from automation.jobs j
  join public.whatsapp_deliveries d on d.owner_id = j.owner_id and d.id = (j.payload->>'delivery_id')::uuid
  join public.whatsapp_campaigns campaign on (campaign.owner_id,campaign.id) = (d.owner_id,d.campaign_id)
  join public.whatsapp_templates t on (t.owner_id,t.id) = (campaign.owner_id,campaign.template_id)
  join public.customers c on (c.owner_id,c.id) = (d.owner_id,d.customer_id)
  join public.owner_workspaces w on w.owner_id = d.owner_id
  left join automation.reminder_snapshots s on (s.owner_id,s.delivery_id) = (d.owner_id,d.id)
  where j.id = p_job;

  v_amount := case when v_metadata.outstanding_paise is not null
    then ' | INR ' || (v_metadata.outstanding_paise / 100.0)::numeric(18,2)::text else '' end;
  v_text := regexp_replace(concat_ws(' | ',left(v_metadata.network_name,100),left(v_metadata.operator_name,100),
    left(v_metadata.display_name,120),v_payload->>'text'),'[[:space:]]+',' ','g');

  if length(v_text || v_amount) > 800 then
    perform public.finish_whatsapp_delivery(p_job,p_lease,'failed');
    return null;
  end if;

  return v_payload || jsonb_build_object('text',v_text || v_amount,
    'locale',coalesce(v_metadata.provider_language,v_payload->>'locale'));
end;
$$;
revoke all on function public.prepare_whatsapp_delivery(uuid,uuid) from public,anon,authenticated;
grant execute on function public.prepare_whatsapp_delivery(uuid,uuid) to service_role;
