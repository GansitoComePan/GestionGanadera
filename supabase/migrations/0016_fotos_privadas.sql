-- ═══════════════════════════════════════════════════════════════════
-- 0016 — Fotos privadas (reemplaza 0009 y 0011)
--
-- PROBLEMA QUE CIERRA:
--   0011 creó `public_storage_select` (SELECT para el rol public sobre el
--   bucket). Con eso cualquiera con la anon key —que va dentro del JS de la
--   app— podía LISTAR y descargar todas las fotos del rancho. Además el
--   bucket se usaba como público (getPublicUrl), así que cada foto quedaba
--   en una URL abierta para siempre.
--
-- SOLUCIÓN:
--   - Bucket privado (public = false): las URLs /object/public/ dejan de
--     funcionar.
--   - La app pide URLs FIRMADAS que caducan (createSignedUrl, ver
--     src/lib/fotoUrls.js), y sólo un miembro del rancho puede pedirlas.
--   - Todas las políticas del bucket exigen es_miembro() (ver 0015).
--
-- Requiere 0015 (función public.es_miembro()).
-- ═══════════════════════════════════════════════════════════════════

UPDATE storage.buckets
   SET public = false
 WHERE id = 'gestion_ganadera_fotos';

-- Fuera la lectura pública de 0011 y las políticas "cualquier
-- authenticated" de 0009 (y las de esta misma migración si se re-corre).
DROP POLICY IF EXISTS public_storage_select ON storage.objects;
DROP POLICY IF EXISTS authenticated_storage_select ON storage.objects;
DROP POLICY IF EXISTS authenticated_storage_insert ON storage.objects;
DROP POLICY IF EXISTS authenticated_storage_update ON storage.objects;
DROP POLICY IF EXISTS authenticated_storage_delete ON storage.objects;
DROP POLICY IF EXISTS miembros_fotos_select ON storage.objects;
DROP POLICY IF EXISTS miembros_fotos_insert ON storage.objects;
DROP POLICY IF EXISTS miembros_fotos_update ON storage.objects;
DROP POLICY IF EXISTS miembros_fotos_delete ON storage.objects;

-- SELECT también es lo que permite generar URLs firmadas.
CREATE POLICY miembros_fotos_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'gestion_ganadera_fotos' AND (SELECT public.es_miembro()));

CREATE POLICY miembros_fotos_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'gestion_ganadera_fotos' AND (SELECT public.es_miembro()));

CREATE POLICY miembros_fotos_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'gestion_ganadera_fotos' AND (SELECT public.es_miembro()))
  WITH CHECK (bucket_id = 'gestion_ganadera_fotos' AND (SELECT public.es_miembro()));

-- La app borra el archivo cuando se retira una foto (useFotos.removeFoto).
CREATE POLICY miembros_fotos_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'gestion_ganadera_fotos' AND (SELECT public.es_miembro()));
