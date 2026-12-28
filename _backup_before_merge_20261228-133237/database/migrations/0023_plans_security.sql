ALTER TABLE autopays ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE plan_reminders ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE unlisted_studios ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE payments ADD CONSTRAINT payments_plan CHECK (plan IN ('month', 'year'));--> statement-breakpoint

GRANT SELECT, INSERT ON autopays TO ink_app;--> statement-breakpoint
GRANT UPDATE (status, next_charge_at, checked_at) ON autopays TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON plan_reminders TO ink_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON unlisted_studios TO ink_app;--> statement-breakpoint
GRANT UPDATE (receipt_no) ON payments TO ink_app;--> statement-breakpoint

CREATE POLICY own_studio ON autopays FOR ALL TO ink_app USING (studio_id = (SELECT current_studio_id()));--> statement-breakpoint
CREATE POLICY admin_reads ON autopays FOR SELECT TO ink_app USING ((SELECT is_admin()));--> statement-breakpoint
CREATE POLICY only_admin ON plan_reminders FOR ALL TO ink_app USING ((SELECT is_admin()));--> statement-breakpoint
-- Only says who is not on a public page.
CREATE POLICY own_choice ON unlisted_studios FOR ALL TO ink_app USING (true);--> statement-breakpoint

-- Receipts count up. The payments that are already here get the first numbers.
CREATE SEQUENCE receipt_numbers;--> statement-breakpoint
GRANT USAGE ON SEQUENCE receipt_numbers TO ink_app;--> statement-breakpoint
UPDATE payments SET receipt_no = numbered.no
FROM (SELECT id, row_number() OVER (ORDER BY paid_at, id) AS no FROM payments WHERE paid_at IS NOT NULL) AS numbered
WHERE payments.id = numbered.id;--> statement-breakpoint
SELECT setval('receipt_numbers', (SELECT count(*) + 1 FROM payments WHERE paid_at IS NOT NULL), false);--> statement-breakpoint

-- "Find an artist". Only what is on an artist's public page anyway.
CREATE FUNCTION find_artists(wanted_city text, wanted_style text, words text, most int, skip int)
RETURNS TABLE (slug text, name text, city text, styles jsonb, starting_price_paise int, cover_id uuid, profile_photo_id uuid, stars numeric, reviews bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT s.slug, s.name, s.city, coalesce(o.styles, '[]'::jsonb), o.starting_price_paise, cover.id, face.id, r.stars, r.total
  FROM public.studios s
  LEFT JOIN public.portfolios o ON o.studio_id = s.id
  LEFT JOIN public.studio_plans p ON p.studio_id = s.id
  -- A photo in the style somebody looks for comes first.
  JOIN LATERAL (
    SELECT id FROM public.photos w WHERE w.studio_id = s.id AND w.kind = 'work'
    ORDER BY (wanted_style <> '' AND lower(w.style) = lower(wanted_style)) DESC, w.position, w.created_at DESC LIMIT 1
  ) cover ON true
  LEFT JOIN LATERAL (
    SELECT id FROM public.photos f WHERE f.studio_id = s.id AND f.kind = 'profile' LIMIT 1
  ) face ON true
  CROSS JOIN LATERAL (
    SELECT round(avg(v.stars), 1) AS stars, count(*) AS total FROM public.reviews v WHERE v.studio_id = s.id AND v.hidden_at IS NULL
  ) r
  WHERE p.blocked_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.unlisted_studios u WHERE u.studio_id = s.id)
    AND (wanted_city = '' OR lower(trim(s.city)) = lower(trim(wanted_city)))
    AND (wanted_style = '' OR coalesce(o.styles, '[]'::jsonb) ? wanted_style
      OR EXISTS (SELECT 1 FROM public.photos w WHERE w.studio_id = s.id AND w.kind = 'work' AND lower(w.style) = lower(wanted_style)))
    AND (words = '' OR strpos(lower(s.name || ' ' || s.city || ' ' || coalesce(o.styles::text, '')), lower(words)) > 0)
  ORDER BY r.stars DESC NULLS LAST, r.total DESC, s.created_at DESC, s.id
  LIMIT least(most, 100) OFFSET skip
$$;--> statement-breakpoint

CREATE FUNCTION artist_filters()
RETURNS TABLE (kind text, value text, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH shown AS (
    SELECT s.id, trim(s.city) AS city, coalesce(o.styles, '[]'::jsonb) AS styles
    FROM public.studios s
    LEFT JOIN public.portfolios o ON o.studio_id = s.id
    LEFT JOIN public.studio_plans p ON p.studio_id = s.id
    WHERE p.blocked_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.unlisted_studios u WHERE u.studio_id = s.id)
      AND EXISTS (SELECT 1 FROM public.photos w WHERE w.studio_id = s.id AND w.kind = 'work')
  )
  -- "mumbai" and "Mumbai" are one city.
  (SELECT 'city', mode() WITHIN GROUP (ORDER BY city), count(*) FROM shown WHERE city <> '' GROUP BY lower(city) ORDER BY 3 DESC, 2 LIMIT 200)
  UNION ALL
  (SELECT 'style', style, count(DISTINCT id) FROM shown, jsonb_array_elements_text(styles) AS style GROUP BY style ORDER BY 3 DESC, 2 LIMIT 40)
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION find_artists(text, text, text, int, int), artist_filters() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION find_artists(text, text, text, int, int), artist_filters() TO ink_app;--> statement-breakpoint

DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON autopays, plan_reminders, unlisted_studios FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON SEQUENCE receipt_numbers FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION find_artists(text, text, text, int, int), artist_filters() FROM %I', api_role);
  END LOOP;
END $$;
