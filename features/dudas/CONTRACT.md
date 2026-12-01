# Contrato de API — `dudas` (Foro de dudas)

Base de la ruta: `/api/f/dudas`

## Decisiones rápidas de la pareja (10 min)

Antes de empezar a programar, pónganse de acuerdo en estos 3 puntos (y anótenlo acá si cambian algo):
1. **Etiquetas de clase:** ¿Dejamos `["Clase 1", "Clase 2", "Clase 3", "General"]` o suman alguna otra?
2. **Al marcar como resuelta:** ¿Se puede elegir una respuesta específica (`respuesta_id`) como solución, o alcanza con un botón general "Marcar resuelta"?
3. **Orden de la lista:** ¿Las dudas abiertas van siempre arriba o simplemente las más nuevas primero?

---

## Tablas sugeridas (`schema.sql`)

- `dudas`: `id serial primary key`, `user_id int not null references users(id) on delete cascade`, `clase text not null`, `titulo text not null`, `detalle text not null`, `resuelta boolean not null default false`, `created_at timestamptz not null default now()`
- `duda_respuestas`: `id serial primary key`, `duda_id int not null references dudas(id) on delete cascade`, `user_id int not null references users(id) on delete cascade`, `parent_id int references duda_respuestas(id) on delete cascade`, `cuerpo text not null`, `es_solucion boolean not null default false`, `created_at timestamptz not null default now()`

---

## Endpoints

### 1. Listar dudas con sus respuestas

`GET /api/f/dudas?clase=&estado=`

- `clase` (opcional): `"Clase 1" | "Clase 2" | "Clase 3" | "General"`
- `estado` (opcional): `"abiertas" | "resueltas"`
- Respuesta `200`:

```json
{
  "dudas": [
    {
      "id": 1,
      "clase": "Clase 2",
      "titulo": "No me carga datos.json en local",
      "detalle": "Abro index.html con doble clic y no muestra nada.",
      "resuelta": false,
      "user_id": 2,
      "autor": "Ana",
      "created_at": "2026-11-30T20:00:00.000Z",
      "respuestas": [
        {
          "id": 10,
          "duda_id": 1,
          "parent_id": null,
          "cuerpo": "Tenés que levantar un servidor local (o probar directo en el lab).",
          "es_solucion": false,
          "user_id": 3,
          "autor": "Juan",
          "created_at": "2026-11-30T20:05:00.000Z"
        }
      ]
    }
  ]
}
```

### 2. Crear una duda

`POST /api/f/dudas`

- Body: `{ "clase": "Clase 2", "titulo": "string (1..140)", "detalle": "string (1..2000)" }`
- Respuesta `201`: `{ "duda": { ... } }`
- Error `400`: `{ "error": "..." }` si falta algún dato, supera los límites o la clase no es válida.

### 3. Responder a una duda (o a otra respuesta)

`POST /api/f/dudas/:id/respuestas`

- Body: `{ "cuerpo": "string (1..2000)", "parent_id": 10 }` (`parent_id` es opcional; si se envía, crea una sub-respuesta anidada debajo de esa respuesta, sin límite de profundidad).
- Respuesta `201`: `{ "respuesta": { ... } }`
- Error `400`: texto vacío/demasiado largo o `parent_id` inválido.
- Error `404`: la duda `:id` o la respuesta padre no existen en esa duda.

### 4. Marcar duda como resuelta (o reabrir)

`PATCH /api/f/dudas/:id/resolver`

- Body (opcional): `{ "resuelta": true, "respuesta_id": 10 }` (si se pasa `respuesta_id` válido de esa duda, marca `es_solucion = true` en esa respuesta).
- Permisos: solo el autor de la duda (`duda.user_id === req.user.id`) o `req.user.role === "admin"`.
- Respuesta `200`: `{ "ok": true, "resuelta": true }`
- Error `403`: `{ "error": "Solo quien preguntó puede marcarla como resuelta" }`
- Error `404`: duda o respuesta no encontrada.
