-- Run only on a disposable synthetic reviewer with no datasets. Replace the placeholder UUID.
do $$
declare
 u uuid:='QA_USER_ID';
 signer text[];
 sample jsonb;
 docs jsonb:='[]';
 small_docs jsonb:='[]';
 gloss text;
 i int:=0; c int; j int; k int; s int; amount int; val float;
begin
 if not exists(select from public.studio_members where user_id=u and synthetic_qa and can_review)
 or exists(select from public.studio_versions where owner_id=u) then raise exception 'Requires empty QA reviewer'; end if;
 with p as (select 'P-'||n as id,(('x'||substr(md5('lsb-v1/P-'||n),1,6))::bit(24)::int%100) as b from generate_series(300,600)n),
 ranked as(select id,case when b<80 then 1 when b<90 then 2 else 3 end grp from p),
 chosen as(select *,row_number() over(partition by grp order by id) r from ranked)
 select array_agg(id order by grp,id) into signer from chosen where r<=(array[7,1,2])[grp];
 for c in 1..6 loop
  gloss:=(array['AYUDA','COSTO','TURNO','DOCUMENTO','PAGO','FECHA'])[c];
  amount:=(array[5,6,7,8,10,12])[c];
  for j in 1..amount loop
   i:=i+1;
   s:=case when j=amount then 9+c%2 when j=amount-1 and amount>=8 then 10-c%2 when j=amount-2 and amount>=7 then 8 else 1+((c+j-2)%7) end;
   val:=c*0.1+0.069*sin(i*2.3);
   sample:=jsonb_build_object('participant',signer[s],'region',(array['LP','CB','SC'])[1+(i-1)%3],
    'sha256',encode(sha256(convert_to('artificial-'||i,'UTF8')),'hex'),'gloss',gloss,'intent',(array[4,2,0,13,3,8])[c],
    'split',case when s<=7 then 'train' when s=8 then 'validation' else 'test' end,
    'frames',5,'features',(select jsonb_agg(rowdata order by f) from (
     select f,jsonb_agg(round((val+0.02*cos(k2+f*0.4))::numeric,5) order by k2) rowdata
     from generate_series(1,5) f cross join generate_series(1,138) k2 group by f) z));
   docs:=docs||jsonb_build_array(sample);
   if j<=2 then small_docs:=small_docs||jsonb_build_array(sample);end if;
  end loop;
 end loop;
 for k in 1..2 loop
  insert into public.studio_versions(owner_id,version,synthetic,items,sources,payload)
  values(u,k,true,case when k=1 then 12 else 48 end,'{}',jsonb_build_object(
  'schema','signalink-lsb-138/v1','synthetic',true,'trainingAllowed',false,'version',k,'extractor','generated-qa-only',
  'samples',case when k=1 then small_docs else docs end));
 end loop;
 insert into public.studio_variant_labels(owner_id,version,sha256,variant)
 select u,2,x->>'sha256',case when x->>'region'='LP' then 'QA-A' else 'QA-B' end
 from jsonb_array_elements(docs) x where x->>'gloss' in ('AYUDA','COSTO','TURNO','PAGO');
end;$$;
select version,items,synthetic from public.studio_versions where owner_id='QA_USER_ID' order by version
