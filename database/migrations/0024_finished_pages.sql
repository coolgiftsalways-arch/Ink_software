-- "Find an artist" only shows finished pages: 6 photos, a text about the artist and a price.
-- server/finished.ts has the same rule.
CREATE OR REPLACE FUNCTION find_artists(wanted_city text, wanted_style text, words text, most int, skip int)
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
    AND length(trim(o.bio)) >= 60 AND o.starting_price_paise IS NOT NULL
    AND (SELECT count(*) FROM public.photos w WHERE w.studio_id = s.id AND w.kind = 'work') >= 6
    AND (wanted_city = '' OR lower(trim(s.city)) = lower(trim(wanted_city)))
    AND (wanted_style = '' OR coalesce(o.styles, '[]'::jsonb) ? wanted_style
      OR EXISTS (SELECT 1 FROM public.photos w WHERE w.studio_id = s.id AND w.kind = 'work' AND lower(w.style) = lower(wanted_style)))
    AND (words = '' OR strpos(lower(s.name || ' ' || s.city || ' ' || coalesce(o.styles::text, '')), lower(words)) > 0)
  ORDER BY r.stars DESC NULLS LAST, r.total DESC, s.created_at DESC, s.id
  LIMIT least(most, 100) OFFSET skip
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION artist_filters()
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
      AND length(trim(o.bio)) >= 60 AND o.starting_price_paise IS NOT NULL
      AND (SELECT count(*) FROM public.photos w WHERE w.studio_id = s.id AND w.kind = 'work') >= 6
  )
  -- "mumbai" and "Mumbai" are one city.
  (SELECT 'city', mode() WITHIN GROUP (ORDER BY city), count(*) FROM shown WHERE city <> '' GROUP BY lower(city) ORDER BY 3 DESC, 2 LIMIT 200)
  UNION ALL
  (SELECT 'style', style, count(DISTINCT id) FROM shown, jsonb_array_elements_text(styles) AS style GROUP BY style ORDER BY 3 DESC, 2 LIMIT 40)
$$;
