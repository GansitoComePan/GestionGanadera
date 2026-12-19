import { useLiveQuery } from 'dexie-react-hooks';
import { db as defaultDb } from '../../sync/db.js';
import { capitalize, categoriaLabel } from '../../utils.js';
import { useFotoUrl } from '../../hooks/useFotoUrl.js';
import './AnimalRow.css';

const DASH = '—';

const ESTADO_VIDA_CLASS = {
  activo: 'animal-row__badge--activo',
  muerto: 'animal-row__badge--muerto',
};

function fallback(value) {
  return value == null || value === '' ? DASH : value;
}

/**
 * Fila (card) de un animal. Datos imperfectos del seed real (p.ej. vaca_1,
 * casi vacía) no deben romper el render: todo campo opcional pasa por
 * `fallback()`. La raza se muestra TAL CUAL viene ('Brangus' vs 'brangus');
 * no se normaliza casing en la UI.
 */
export function AnimalRow({ animal, onClick, selectionMode, selected, onToggle, db = defaultDb }) {
  // Usa el índice animal_id (antes cada fila recorría TODA la tabla fotos).
  const foto = useLiveQuery(
    async () => {
      const f = await db.fotos
        .where('animal_id').equals(animal.client_id)
        .filter((x) => x.deleted_at == null)
        .first();
      if (!f) return null;
      // Prioriza la copia local (funciona sin señal) sobre Storage.
      const d = await db.fotos_data.get(f.client_id);
      return { dataUrl: d?.data_url ?? null, storagePath: f.storage_path ?? null };
    },
    [db, animal.client_id],
    null
  );
  // Bucket privado: URL firmada, pedida fuera del liveQuery (ver useFotoUrl).
  const remoteUrl = useFotoUrl(foto && !foto.dataUrl ? foto.storagePath : null);
  const fotoThumb = foto?.dataUrl ?? remoteUrl;

  function handleClick() {
    if (selectionMode) {
      onToggle?.(animal.client_id);
    } else {
      onClick?.();
    }
  }

  return (
    <li className={`animal-row${selected ? ' animal-row--selected' : ''}`}>
      <button
        type="button"
        className="animal-row__tap"
        onClick={handleClick}
        aria-label={selectionMode
          ? `Seleccionar animal, ${categoriaLabel(animal.categoria, animal.sexo)} arete ${fallback(animal.arete_local)}`
          : `Editar animal, ${categoriaLabel(animal.categoria, animal.sexo)} arete ${fallback(animal.arete_local)}`}
      >
        <div className="animal-row__header">
          {selectionMode && (
            <span className={`animal-row__checkbox${selected ? ' animal-row__checkbox--checked' : ''}`}>
              {selected && '✓'}
            </span>
          )}
          {fotoThumb && (
            <img src={fotoThumb} alt="" className="animal-row__thumb" />
          )}
          <span className="animal-row__arete">
            {categoriaLabel(animal.categoria, animal.sexo)} Arete {fallback(animal.arete_local)}
            {animal.nombre && <span className="animal-row__nombre"> — {animal.nombre}</span>}
          </span>
          <span
            className={`animal-row__badge ${ESTADO_VIDA_CLASS[animal.estado_vida] ?? ''}`}
          >
            {capitalize(animal.estado_vida)}
          </span>
        </div>

        <dl className="animal-row__details">
          <div>
            <dt>SINIIGA</dt>
            <dd>{fallback(animal.arete_siniiga)}</dd>
          </div>
          {animal.categoria === 'cria' && (
            <div>
              <dt>Sexo</dt>
              <dd>{fallback(capitalize(animal.sexo))}</dd>
            </div>
          )}
          <div>
            <dt>Potrero actual</dt>
            <dd>{fallback(animal.potrero_nombre)}</dd>
          </div>
          <div>
            <dt>Raza</dt>
            <dd>{fallback(animal.raza)}</dd>
          </div>
          <div>
            <dt>Color</dt>
            <dd>{fallback(animal.color)}</dd>
          </div>
        </dl>
      </button>
    </li>
  );
}
