/**
 * Fechas de calendario (YYYY-MM-DD) en la HORA LOCAL del dispositivo.
 *
 * NO usar `date.toISOString().slice(0, 10)` para "la fecha de hoy":
 * toISOString() convierte a UTC, así que en México (UTC-6) después de las
 * 6 pm devuelve el día SIGUIENTE. Un movimiento o una muerte registrados en
 * la tarde quedaban con fecha de mañana.
 *
 * Este módulo no depende de React ni de Supabase: lo usan tanto la UI como
 * el motor de sync.
 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

/** Fecha local de `date` (por defecto, ahora) como 'YYYY-MM-DD'. */
export function localDateIso(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Atajo: la fecha local de hoy como 'YYYY-MM-DD'. */
export function todayLocalIso() {
  return localDateIso(new Date());
}
