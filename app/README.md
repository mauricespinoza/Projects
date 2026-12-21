# Gestor Académico

App personal de tareas y proyectos para investigación académica. React + Vite + Tailwind.

- `npm run dev` — desarrollo local.
- `npm run build` — build normal.
- `npm run build:standalone` — genera `dist-standalone/index.html`, un único archivo que se abre con doble clic sin servidor.

## Sincronización multi-dispositivo (opcional)

Sin cuenta, los datos viven solo en el dispositivo (localStorage / `window.storage`). Para usar la app desde celular y desktop con los mismos datos:

1. Crea un proyecto gratuito en [supabase.com](https://supabase.com).
2. En el **SQL Editor** de Supabase ejecuta una sola vez:

   ```sql
   create table kv_store (
     user_id uuid not null default auth.uid(),
     key text not null,
     value jsonb,
     updated_at timestamptz not null default now(),
     primary key (user_id, key)
   );
   alter table kv_store enable row level security;
   create policy "own rows" on kv_store
     for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
   ```

3. En la app, botón **Cuenta** → pega la URL del proyecto y la **anon key** (Settings → API). Esto se hace una vez por dispositivo.
4. Crea tu cuenta (correo + contraseña) e inicia sesión. En el primer login desde el dispositivo con datos, la app ofrece subirlos a la nube.

Notas: la anon key es pública por diseño; los datos los protege Row Level Security por usuario. Conflictos entre dispositivos se resuelven por última escritura (se recomienda editar desde una sesión a la vez). Para que la app sea accesible desde el celular necesitas servirla desde una URL (por ejemplo, deploy del build en Netlify/Vercel/GitHub Pages, todos con capa gratuita) — el HTML standalone también funciona si te lo copias al teléfono, pero una URL es más cómoda.

## IA (sugerencias de actividades y análisis de bitácora)

Tres proveedores, configurables desde el engranaje junto a "Sugerir con IA" en un proyecto:

- **Google Gemini** (default): gratis con key propia — créala en [aistudio.google.com/apikey](https://aistudio.google.com/apikey) y pégala en el engranaje. La key queda en tu storage personal; no compartas tu respaldo JSON con la key adentro.
- **Ollama local**: gratis y privado; requiere [Ollama](https://ollama.com) corriendo con un modelo descargado (`ollama pull llama3.1`).
- **Claude**: requiere API key de Anthropic (`VITE_ANTHROPIC_API_KEY` en desarrollo).

## Bandeja de Claude (tareas desde la Revisión de prioridades)

La rutina de Claude "Revisión de prioridades" (7:55, 11:55 y 17:55) deja las acciones que encuentra en tu correo, calendario y Teams en un archivo JSON dentro de un repositorio **privado** de GitHub (no en este repositorio, que es público). La app solo lee ese archivo y muestra lo nuevo sobre la matriz de Eisenhower; cada tarea entra a tus datos únicamente cuando presionas **Agregar**. La rutina nunca escribe en tus datos (localStorage ni Supabase).

Configuración, una vez por dispositivo (pestaña Tareas → Bandeja de Claude → Configurar):

1. Repositorio: `dueño/nombre` del repositorio privado (por ejemplo `mauricespinoza/gestor-academico-datos`).
2. Archivo: `inbox.json` (por defecto).
3. Clave: en GitHub → Settings → Developer settings → Fine-grained tokens, crea una con acceso solo a ese repositorio y permiso **Contents: Read-only**. Queda guardada solo en este dispositivo (localStorage), no en la nube ni en los respaldos.

Formato del archivo (`schemaVersion: 1`):

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-22T10:55:00Z",
  "items": [
    {
      "id": "rev-20261222-pauta-osvaldo",
      "name": "Enviar pauta a Osvaldo",
      "description": "",
      "important": true,
      "urgent": true,
      "deadline": "2026-12-23",
      "startDate": null,
      "project": "Seminario de investigación",
      "activity": "Evaluación",
      "origin": "Correo de Osvaldo, 21 dic",
      "addToCalendar": false,
      "createdAt": "2026-12-22T10:55:00Z"
    }
  ]
}
```

- `id` debe ser estable entre corridas: los ids ya aceptados o descartados no vuelven a aparecer (se guardan en `app:meta.inboxHandled`).
- `project` se asocia por nombre (sin distinguir mayúsculas) a un proyecto activo; si no existe, la tarea entra suelta. `activity` crea la fila del Gantt dentro de ese proyecto si no existía.
- Fechas en `YYYY-MM-DD`; una fecha mal formada se ignora y un ítem sin `id` o `name` se descarta.
