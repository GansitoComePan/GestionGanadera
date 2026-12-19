import { supabase as defaultSupabase } from './supabaseClient.js';

/**
 * URLs de fotos del bucket PRIVADO (ver supabase/migrations/0016).
 *
 * Antes se usaba getPublicUrl(): el bucket era público y, con la política
 * de 0011, cualquiera con la anon key podía listar y descargar todas las
 * fotos. Ahora cada foto se pide con una URL FIRMADA que caduca, y sólo un
 * miembro del rancho (es_miembro()) puede generarla.
 *
 * Caché en memoria: cada fila de la lista pediría su URL en cada render;
 * se reutiliza mientras le quede margen de vida y se deduplican las
 * peticiones simultáneas a la misma foto.
 */

export const FOTOS_BUCKET =
  import.meta.env.VITE_SUPABASE_STORAGE_BUCKET || 'gestion_ganadera_fotos';

// Vida de la URL firmada y margen para renovarla antes de que caduque.
const TTL_SECONDS = 60 * 60; // 1 hora
const RENEW_MARGIN_MS = 5 * 60 * 1000; // 5 minutos

const cache = new Map(); // storage_path -> { url, expiresAt }
const inFlight = new Map(); // storage_path -> Promise<string|null>

/**
 * Devuelve una URL firmada para `storagePath`, o null si no se pudo (sin
 * red, sin permiso, archivo inexistente). Nunca lanza: una foto que no carga
 * no debe romper la pantalla.
 */
export async function getFotoUrl(storagePath, { supabase = defaultSupabase, now = Date.now } = {}) {
  if (!storagePath) return null;

  const cached = cache.get(storagePath);
  if (cached && cached.expiresAt - RENEW_MARGIN_MS > now()) return cached.url;

  if (inFlight.has(storagePath)) return inFlight.get(storagePath);

  const request = (async () => {
    try {
      const { data, error } = await supabase.storage
        .from(FOTOS_BUCKET)
        .createSignedUrl(storagePath, TTL_SECONDS);
      if (error || !data?.signedUrl) return null;
      cache.set(storagePath, { url: data.signedUrl, expiresAt: now() + TTL_SECONDS * 1000 });
      return data.signedUrl;
    } catch {
      return null;
    } finally {
      inFlight.delete(storagePath);
    }
  })();

  inFlight.set(storagePath, request);
  return request;
}

/** Olvida la URL guardada de una foto (p.ej. al retirarla). */
export function forgetFotoUrl(storagePath) {
  cache.delete(storagePath);
}

/** Sólo para tests. */
export function _resetFotoUrlCache() {
  cache.clear();
  inFlight.clear();
}
