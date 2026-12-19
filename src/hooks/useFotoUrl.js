import { useEffect, useState } from 'react';
import { getFotoUrl } from '../lib/fotoUrls.js';

/**
 * URL firmada (bucket privado) de una foto en Supabase Storage.
 * Devuelve null mientras carga, si no hay `storagePath` o si no se pudo
 * obtener (p.ej. sin señal: en ese caso la UI usa la copia local si existe).
 *
 * Se pide FUERA de useLiveQuery a propósito: Dexie sólo admite operaciones
 * de Dexie dentro de un liveQuery, y una llamada de red ahí rompe su
 * observación de cambios.
 */
export function useFotoUrl(storagePath) {
  const [url, setUrl] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    if (!storagePath) return undefined;
    getFotoUrl(storagePath).then((signed) => {
      if (!cancelled) setUrl(signed);
    });
    return () => {
      cancelled = true;
    };
  }, [storagePath]);

  return url;
}
