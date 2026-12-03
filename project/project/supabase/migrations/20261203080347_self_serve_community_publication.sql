-- Directory setup updates just the directory fields, including on a seller's existing storefront.
CREATE OR REPLACE FUNCTION public.publish_community_business(owner_id uuid, directory jsonb)
RETURNS text LANGUAGE sql SET search_path='' AS $$
  UPDATE public.store_settings s
  SET layout_config=jsonb_set(coalesce(s.layout_config,'{}'::jsonb), '{business_directory}',
    coalesce(s.layout_config->'business_directory','{}'::jsonb) || directory),
    updated_at=now()
  WHERE s.seller_id=owner_id AND s.subdomain IS NOT NULL
    AND public.following_directory_valid(directory)
  RETURNING s.subdomain
$$;

CREATE OR REPLACE FUNCTION public.publish_community_update(owner_id uuid, slug text, title_text text, body_text text)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('following-announcement:' || owner_id,0));
  PERFORM 1 FROM public.store_settings s WHERE s.seller_id=owner_id AND s.subdomain=slug
    AND public.following_directory_valid(s.layout_config->'business_directory') FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF EXISTS (
    SELECT 1 FROM public.following_announcements
    WHERE seller_id=owner_id AND created_at>now()-interval '1 day'
  ) THEN RETURN NULL; END IF;
  INSERT INTO public.following_announcements(seller_id,page_slug,title,body,status)
    VALUES(owner_id,slug,title_text,body_text,'approved') RETURNING id INTO item;
  RETURN item;
END
$$;

DROP TRIGGER IF EXISTS following_announcement ON public.following_announcements;
CREATE TRIGGER following_announcement AFTER INSERT OR UPDATE OF status ON public.following_announcements
  FOR EACH ROW EXECUTE FUNCTION public.following_capture_change('announcement','id');

CREATE OR REPLACE FUNCTION public.community_recent_updates(city_name text, state_code text)
RETURNS TABLE(id uuid, title text, page_slug text, business_name text)
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT a.id, a.title, a.page_slug, s.store_name
  FROM public.following_announcements a JOIN public.store_settings s
    ON s.seller_id=a.seller_id AND s.subdomain=a.page_slug
  WHERE a.status='approved' AND a.created_at>now()-interval '30 days'
    AND public.following_directory_valid(s.layout_config->'business_directory')
    AND public.following_community(s.layout_config->'business_directory'->>'city',
        s.layout_config->'business_directory'->>'state')=public.following_community(city_name,state_code)
  ORDER BY a.created_at DESC, a.id LIMIT 6
$$;

REVOKE ALL ON FUNCTION public.publish_community_business(uuid,jsonb),
  public.publish_community_update(uuid,text,text,text), public.community_recent_updates(text,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.publish_community_business(uuid,jsonb),
  public.publish_community_update(uuid,text,text,text), public.community_recent_updates(text,text) TO service_role;
