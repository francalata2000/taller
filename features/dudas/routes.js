// Feature dudas (Foro de dudas): endpoints REST con PostgreSQL parametrizado ($1, $2),
// validación de entradas y control de permisos para resolver dudas.
const CLASES_VALIDAS = ["Clase 1", "Clase 2", "Clase 3", "General"];

function parseId(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export default function register({ router, db, needUser, needCourse, wrap, broadcast }) {
  // 1. Listar dudas con sus respuestas (más nuevas primero)
  router.get("/", needUser, needCourse, wrap(async (req, res) => {
    const clase = typeof req.query.clase === "string" ? req.query.clase.trim() : "";
    const estado = typeof req.query.estado === "string" ? req.query.estado.trim().toLowerCase() : "";

    if (clase && !CLASES_VALIDAS.includes(clase)) {
      return res.status(400).json({ error: "Clase no válida" });
    }
    if (estado && estado !== "abiertas" && estado !== "resueltas") {
      return res.status(400).json({ error: "Estado no válido" });
    }

    const conditions = [];
    const params = [];
    if (clase) {
      params.push(clase);
      conditions.push(`d.clase = $${params.length}`);
    }
    if (estado === "abiertas") {
      conditions.push("d.resuelta = false");
    } else if (estado === "resueltas") {
      conditions.push("d.resuelta = true");
    }

    const where = conditions.length ? `where ${conditions.join(" and ")}` : "";
    const { rows: dudasRows } = await db.query(
      `select d.id, d.clase, d.titulo, d.detalle, d.resuelta, d.user_id, u.name as autor, d.created_at
       from dudas d
       join users u on u.id = d.user_id
       ${where}
       order by d.created_at desc, d.id desc
       limit 100`,
      params
    );

    if (!dudasRows.length) {
      return res.json({ dudas: [] });
    }

    const dudaIds = dudasRows.map((d) => d.id);
    const { rows: respRows } = await db.query(
      `select r.id, r.duda_id, r.parent_id, r.cuerpo, r.es_solucion, r.user_id, u.name as autor, r.created_at
       from duda_respuestas r
       join users u on u.id = r.user_id
       where r.duda_id = any($1::int[])
       order by r.created_at asc, r.id asc`,
      [dudaIds]
    );

    const respuestasPorDuda = new Map();
    for (const r of respRows) {
      let lista = respuestasPorDuda.get(r.duda_id);
      if (!lista) {
        lista = [];
        respuestasPorDuda.set(r.duda_id, lista);
      }
      lista.push(r);
    }

    const dudas = dudasRows.map((d) => ({
      ...d,
      respuestas: respuestasPorDuda.get(d.id) || [],
    }));

    res.json({ dudas });
  }));

  // 2. Crear una duda
  router.post("/", needUser, needCourse, wrap(async (req, res) => {
    const clase = String(req.body?.clase ?? "").trim();
    const titulo = String(req.body?.titulo ?? "").trim();
    const detalle = String(req.body?.detalle ?? "").trim();

    if (!CLASES_VALIDAS.includes(clase)) {
      return res.status(400).json({ error: "Elegí una clase válida (Clase 1, Clase 2, Clase 3 o General)" });
    }
    if (!titulo || titulo.length > 140) {
      return res.status(400).json({ error: "El título debe tener entre 1 y 140 caracteres" });
    }
    if (!detalle || detalle.length > 2000) {
      return res.status(400).json({ error: "El detalle debe tener entre 1 y 2000 caracteres" });
    }

    const { rows } = await db.query(
      `insert into dudas (user_id, clase, titulo, detalle)
       values ($1, $2, $3, $4)
       returning id, clase, titulo, detalle, resuelta, user_id, created_at`,
      [req.user.id, clase, titulo, detalle]
    );

    const duda = { ...rows[0], autor: req.user.name, respuestas: [] };
    broadcast({
      name: req.user.name,
      task: `Nueva duda (${clase})`,
      kind: "text",
      content: titulo,
      at: new Date().toISOString(),
    });
    res.status(201).json({ duda });
  }));

  // 3. Responder a una duda (o a otra respuesta mediante parent_id opcional)
  router.post("/:id/respuestas", needUser, needCourse, wrap(async (req, res) => {
    const dudaId = parseId(req.params.id);
    if (!dudaId) {
      return res.status(400).json({ error: "ID de duda inválido" });
    }

    const cuerpo = String(req.body?.cuerpo ?? "").trim();
    if (!cuerpo || cuerpo.length > 2000) {
      return res.status(400).json({ error: "La respuesta debe tener entre 1 y 2000 caracteres" });
    }

    const { rows: existe } = await db.query("select id from dudas where id = $1", [dudaId]);
    if (!existe[0]) {
      return res.status(404).json({ error: "Duda no encontrada" });
    }

    const rawParentId = req.body?.parent_id;
    let parentId = null;
    if (rawParentId !== undefined && rawParentId !== null && rawParentId !== "") {
      parentId = parseId(rawParentId);
      if (!parentId) {
        return res.status(400).json({ error: "ID de respuesta padre inválido" });
      }
      const { rows: padre } = await db.query(
        "select id from duda_respuestas where id = $1 and duda_id = $2",
        [parentId, dudaId]
      );
      if (!padre[0]) {
        return res.status(404).json({ error: "Respuesta padre no encontrada para esta duda" });
      }
    }

    const { rows } = await db.query(
      `insert into duda_respuestas (duda_id, user_id, parent_id, cuerpo)
       values ($1, $2, $3, $4)
       returning id, duda_id, parent_id, cuerpo, es_solucion, user_id, created_at`,
      [dudaId, req.user.id, parentId, cuerpo]
    );

    const respuesta = { ...rows[0], autor: req.user.name };
    res.status(201).json({ respuesta });
  }));

  // 4. Marcar duda como resuelta (o reabrir)
  router.patch("/:id/resolver", needUser, needCourse, wrap(async (req, res) => {
    const dudaId = parseId(req.params.id);
    if (!dudaId) {
      return res.status(400).json({ error: "ID de duda inválido" });
    }

    const { rows: dudas } = await db.query(
      "select id, user_id, resuelta from dudas where id = $1",
      [dudaId]
    );
    const duda = dudas[0];
    if (!duda) {
      return res.status(404).json({ error: "Duda no encontrada" });
    }

    if (duda.user_id !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({ error: "Solo quien preguntó puede marcarla como resuelta" });
    }

    const rawResuelta = req.body?.resuelta;
    if (rawResuelta !== undefined && typeof rawResuelta !== "boolean") {
      return res.status(400).json({ error: "El campo resuelta debe ser booleano" });
    }
    const resuelta = rawResuelta === undefined ? true : rawResuelta;

    const rawRespuestaId = req.body?.respuesta_id;
    let respuestaId = null;
    if (rawRespuestaId !== undefined && rawRespuestaId !== null) {
      respuestaId = parseId(rawRespuestaId);
      if (!respuestaId) {
        return res.status(400).json({ error: "ID de respuesta inválido" });
      }
      const { rows: resp } = await db.query(
        "select id from duda_respuestas where id = $1 and duda_id = $2",
        [respuestaId, dudaId]
      );
      if (!resp[0]) {
        return res.status(404).json({ error: "Respuesta no encontrada para esta duda" });
      }
    }

    const client = await db.connect();
    try {
      await client.query("begin");
      await client.query("update dudas set resuelta = $1 where id = $2", [resuelta, dudaId]);
      if (!resuelta) {
        await client.query("update duda_respuestas set es_solucion = false where duda_id = $1", [dudaId]);
      } else if (respuestaId !== null) {
        await client.query("update duda_respuestas set es_solucion = false where duda_id = $1", [dudaId]);
        await client.query(
          "update duda_respuestas set es_solucion = true where id = $1 and duda_id = $2",
          [respuestaId, dudaId]
        );
      }
      await client.query("commit");
    } catch (e) {
      await client.query("rollback").catch(() => {});
      throw e;
    } finally {
      client.release();
    }

    res.json({ ok: true, resuelta });
  }));
}
