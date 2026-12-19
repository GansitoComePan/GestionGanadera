-- ═══════════════════════════════════════════════════════════════════
-- 0015 — Acceso sólo para MIEMBROS del rancho (reemplaza 0007)
--
-- PROBLEMA QUE CIERRA:
--   0007 daba acceso total a cualquier usuario `authenticated`. Aunque la
--   app no tiene botón de registro, la API de Supabase Auth sí acepta
--   registros (signUp) con la anon key, que va dentro del JS de la app.
--   Cualquiera podía crearse una cuenta y leer/editar/borrar TODO el rancho.
--
-- SOLUCIÓN:
--   Tabla `miembros` (user_id de auth.users) + función es_miembro().
--   Todas las políticas exigen ser miembro, además de estar autenticado.
--   Una cuenta creada por la API sin estar en `miembros` no ve ni escribe
--   nada (0 filas, inserts rechazados). Se recomienda TAMBIÉN apagar los
--   registros en el Dashboard (Authentication > Sign In / Providers >
--   "Allow new users to sign up"), pero esto ya no depende de ese ajuste.
--
-- ALTA DE UN USUARIO NUEVO (dueño, trabajador, veterinario):
--   1) Dashboard > Authentication > Users > Add user (correo + contraseña).
--   2) SQL Editor:
--        INSERT INTO miembros (user_id, nota)
--        SELECT id, 'Trabajador' FROM auth.users WHERE email = 'correo@ejemplo.com';
--   Para quitarle el acceso:
--        DELETE FROM miembros
--         WHERE user_id = (SELECT id FROM auth.users WHERE email = 'correo@ejemplo.com');
--
-- SIN BORRADO FÍSICO:
--   La app sólo hace soft-delete (deleted_at). Se eliminan las políticas
--   DELETE de las tablas de datos: ni la app ni alguien con una sesión
--   robada puede borrar filas para siempre. (Storage conserva su DELETE:
--   la app sí borra el archivo de una foto retirada.)
--
-- Idempotente: CREATE ... IF NOT EXISTS, CREATE OR REPLACE, DROP POLICY
-- IF EXISTS antes de cada CREATE POLICY.
-- ═══════════════════════════════════════════════════════════════════

-- ── Tabla de miembros ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS miembros (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nota       TEXT,                                -- p.ej. 'Dueño', 'Trabajador', 'MVZ'
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE miembros IS 'Usuarios con acceso a los datos del rancho. Estar autenticado NO basta: hay que estar aquí.';

-- RLS habilitado y SIN políticas: desde la app (anon/authenticated) nadie
-- puede leer ni modificar esta tabla. Sólo se administra desde el SQL
-- Editor / Dashboard (rol postgres / service_role).
ALTER TABLE miembros ENABLE ROW LEVEL SECURITY;

-- Los usuarios que YA existen hoy quedan como miembros, para que la app
-- siga funcionando sin pasos extra al aplicar esta migración.
-- ⚠️ Revisa la lista después (SELECT * FROM miembros m JOIN auth.users u
-- ON u.id = m.user_id;) y borra cualquier cuenta que no reconozcas.
INSERT INTO miembros (user_id, nota)
SELECT id, 'Alta automática (0015)' FROM auth.users
ON CONFLICT (user_id) DO NOTHING;

-- ── es_miembro() ────────────────────────────────────────────────────
-- SECURITY DEFINER: consulta `miembros` saltándose su RLS (que no tiene
-- políticas). search_path fijo para que no se pueda secuestrar con objetos
-- de otro schema. Devuelve false para anon (auth.uid() = NULL).
CREATE OR REPLACE FUNCTION public.es_miembro()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.miembros WHERE user_id = auth.uid());
$$;

REVOKE ALL ON FUNCTION public.es_miembro() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_miembro() TO anon, authenticated;

COMMENT ON FUNCTION public.es_miembro() IS 'true si el usuario de la sesión está en miembros. Base de todas las políticas RLS.';

-- ── Políticas de las 8 tablas de datos ──────────────────────────────
-- `(SELECT public.es_miembro())` entre paréntesis: Postgres la evalúa UNA
-- vez por consulta (initPlan) en lugar de una vez por fila.
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'potreros', 'animales', 'historial_categoria', 'movimientos',
    'eventos_reproductivos', 'defunciones', 'ventas', 'fotos'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);

    -- Fuera las políticas anteriores (0006 / 0007 / re-ejecución de 0015).
    EXECUTE format('DROP POLICY IF EXISTS authenticated_todo ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS authenticated_select ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS authenticated_insert ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS authenticated_update ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS authenticated_delete ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS miembros_select ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS miembros_insert ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS miembros_update ON %I', t);

    EXECUTE format(
      'CREATE POLICY miembros_select ON %I
         FOR SELECT TO authenticated
         USING ((SELECT public.es_miembro()))', t);

    EXECUTE format(
      'CREATE POLICY miembros_insert ON %I
         FOR INSERT TO authenticated
         WITH CHECK ((SELECT public.es_miembro()))', t);

    EXECUTE format(
      'CREATE POLICY miembros_update ON %I
         FOR UPDATE TO authenticated
         USING ((SELECT public.es_miembro()))
         WITH CHECK ((SELECT public.es_miembro()))', t);

    -- Sin política DELETE a propósito (ver encabezado): soft-delete sólo.

    EXECUTE format(
      'COMMENT ON POLICY miembros_select ON %I IS
         ''Sólo miembros del rancho (tabla miembros) leen. anon y cuentas ajenas: 0 filas.''', t);
    EXECUTE format(
      'COMMENT ON POLICY miembros_update ON %I IS
         ''Sólo miembros actualizan (incluye soft-delete vía deleted_at). No hay DELETE físico.''', t);
  END LOOP;
END $$;

-- ── Vistas: que respeten el RLS de quien consulta ───────────────────
-- Por defecto una vista corre con los permisos de su dueño (postgres) y
-- se SALTA el RLS de las tablas: v_potrero_actual y las vistas de auditoría
-- quedaban legibles para anon a través de la API. Con security_invoker
-- (Postgres 15+) aplican las mismas políticas que las tablas de abajo.
ALTER VIEW IF EXISTS v_potrero_actual SET (security_invoker = on);
ALTER VIEW IF EXISTS v_integridad_padres SET (security_invoker = on);
ALTER VIEW IF EXISTS v_integridad_padres_eventos SET (security_invoker = on);
