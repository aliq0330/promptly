-- Alıntının notunu düzenleme (docs/history/498-*): alıntı kartının/sayfasının ⋮ menüsüne "Notu düzenle". `content_quotes`'a istemci yazamaz
-- (insert/update yok, yalnız kendi alıntısını silme), bu yüzden tek yazma yolu `create_quote` gibi bir SECURITY DEFINER RPC'dir: yalnız alıntının SAHİBİ,
-- askı/paylaşım engeli `_assert_can_act(true)` ile (yeni alıntıdakiyle aynı), not ≤ 500 (`content_quotes_note_len`), boş not = notu kaldır.
-- Yalnız EKLEME (expand): mevcut tablo/fonksiyonlara dokunulmaz.

create or replace function public.update_quote_note(p_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_owner uuid;
begin
  if v_actor is null then
    raise exception 'not_authenticated';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'invalid_note';
  end if;

  select author_id into v_owner from public.content_quotes where id = p_id for update;
  -- Başkasının alıntısı için de aynı yanıt: varlığı sızmasın.
  if not found or v_owner <> v_actor then
    raise exception 'quote_not_found';
  end if;

  perform public._assert_can_act(true);

  update public.content_quotes set note = v_note where id = p_id;
end;
$$;

revoke all on function public.update_quote_note(uuid, text) from public, anon;
grant execute on function public.update_quote_note(uuid, text) to authenticated;
