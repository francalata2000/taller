// Feature dudas (Foro de dudas): interfaz construida con h() y api() según CONTRACT.md.
const CLASES = ["Clase 1", "Clase 2", "Clase 3", "General"];
const ESTADOS = [
  { value: "", label: "Todas" },
  { value: "abiertas", label: "Abiertas" },
  { value: "resueltas", label: "Resueltas" },
];

function formatFecha(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("es-AR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 16);
  }
}

function armarArbolRespuestas(respuestas) {
  const porId = new Map();
  const raices = [];
  for (const r of respuestas) {
    porId.set(r.id, { ...r, hijas: [] });
  }
  for (const nodo of porId.values()) {
    if (nodo.parent_id != null && porId.has(nodo.parent_id)) {
      porId.get(nodo.parent_id).hijas.push(nodo);
    } else {
      raices.push(nodo);
    }
  }
  return raices;
}

function crearDatosMuestra(me) {
  const ahora = Date.now();
  return [
    {
      id: 1,
      clase: "Clase 2",
      titulo: "No me carga datos.json en local",
      detalle: "Abro index.html con doble clic y no muestra nada en la pantalla.",
      resuelta: false,
      user_id: me.id,
      autor: me.name,
      created_at: new Date(ahora - 15 * 60 * 1000).toISOString(),
      respuestas: [
        {
          id: 101,
          duda_id: 1,
          parent_id: null,
          cuerpo: "Tenés que levantar un servidor local (por ejemplo npm start) o probar directo en el lab.",
          es_solucion: false,
          user_id: me.id + 100,
          autor: "Juan",
          created_at: new Date(ahora - 10 * 60 * 1000).toISOString(),
        },
        {
          id: 103,
          duda_id: 1,
          parent_id: 101,
          cuerpo: "¡Gracias! Probé con npm start y cargó perfecto.",
          es_solucion: false,
          user_id: me.id,
          autor: me.name,
          created_at: new Date(ahora - 5 * 60 * 1000).toISOString(),
        },
      ],
    },
    {
      id: 2,
      clase: "Clase 1",
      titulo: "¿Cómo actualizo mi página en el Showcase?",
      detalle: "Quiero cambiar los colores de style.css sin perder el link que ya compartí.",
      resuelta: true,
      user_id: me.id + 100,
      autor: "Juan",
      created_at: new Date(ahora - 90 * 60 * 1000).toISOString(),
      respuestas: [
        {
          id: 102,
          duda_id: 2,
          parent_id: null,
          cuerpo: "Volvé a subir los archivos juntos desde la consigna: se reemplazan y conserva el mismo link.",
          es_solucion: true,
          user_id: me.id + 200,
          autor: "Pedro (docente)",
          created_at: new Date(ahora - 60 * 60 * 1000).toISOString(),
        },
      ],
    },
  ];
}

export async function mount({ root, api, h, me, feature }) {
  const modoMuestra = Boolean(feature && feature.hasApi === false);
  let muestra = modoMuestra ? crearDatosMuestra(me) : [];
  let nextMuestraId = 10;
  let nextRespId = 200;

  let filtroClase = "";
  let filtroEstado = "";
  const abiertas = new Set();

  const errGlobal = h("p", { class: "error" });
  const resumen = h("p", { class: "muted dudas-resumen" });
  const lista = h("div", { class: "dudas-lista" });
  const filtrosWrap = h("div", { class: "card dudas-filtros" });

  // Adaptador de datos: usa la API real cuando el backend está activo, o datos de muestra si aún no se integró.
  async function listarDudas() {
    if (modoMuestra) {
      return muestra
        .filter((d) => (!filtroClase || d.clase === filtroClase))
        .filter((d) => (
          !filtroEstado ||
          (filtroEstado === "abiertas" && !d.resuelta) ||
          (filtroEstado === "resueltas" && d.resuelta)
        ))
        .slice()
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at) || b.id - a.id);
    }
    const qs = new URLSearchParams();
    if (filtroClase) qs.set("clase", filtroClase);
    if (filtroEstado) qs.set("estado", filtroEstado);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const { dudas } = await api(`/api/f/dudas${suffix}`);
    return dudas || [];
  }

  async function crearDuda({ clase, titulo, detalle }) {
    if (modoMuestra) {
      const nueva = {
        id: nextMuestraId++,
        clase,
        titulo: titulo.trim(),
        detalle: detalle.trim(),
        resuelta: false,
        user_id: me.id,
        autor: me.name,
        created_at: new Date().toISOString(),
        respuestas: [],
      };
      muestra.unshift(nueva);
      return nueva;
    }
    const { duda } = await api("/api/f/dudas", { clase, titulo, detalle });
    return duda;
  }

  async function crearRespuesta(dudaId, cuerpo, parentId = null) {
    if (modoMuestra) {
      const target = muestra.find((d) => d.id === dudaId);
      if (!target) throw new Error("Duda no encontrada");
      if (parentId != null && !target.respuestas.some((r) => r.id === parentId)) {
        throw new Error("Respuesta padre no encontrada para esta duda");
      }
      const resp = {
        id: nextRespId++,
        duda_id: dudaId,
        parent_id: parentId,
        cuerpo: cuerpo.trim(),
        es_solucion: false,
        user_id: me.id,
        autor: me.name,
        created_at: new Date().toISOString(),
      };
      target.respuestas.push(resp);
      return resp;
    }
    const body = parentId != null ? { cuerpo, parent_id: parentId } : { cuerpo };
    const { respuesta } = await api(`/api/f/dudas/${dudaId}/respuestas`, body);
    return respuesta;
  }

  async function resolverDuda(dudaId, payload) {
    if (modoMuestra) {
      const target = muestra.find((d) => d.id === dudaId);
      if (!target) throw new Error("Duda no encontrada");
      if (target.user_id !== me.id && me.role !== "admin") {
        throw new Error("Solo quien preguntó puede marcarla como resuelta");
      }
      const resuelta = payload.resuelta === undefined ? true : Boolean(payload.resuelta);
      target.resuelta = resuelta;
      if (!resuelta) {
        for (const r of target.respuestas) r.es_solucion = false;
      } else if (payload.respuesta_id != null) {
        for (const r of target.respuestas) r.es_solucion = r.id === payload.respuesta_id;
      }
      return { ok: true, resuelta };
    }
    return api(`/api/f/dudas/${dudaId}/resolver`, payload, "PATCH");
  }

  // Formulario para abrir una duda nueva
  const formErr = h("p", { class: "error" });
  const selectClase = h(
    "select",
    { id: "duda-clase", name: "clase", required: true },
    CLASES.map((c) => h("option", { value: c }, c))
  );
  const inputTitulo = h("input", {
    id: "duda-titulo",
    name: "titulo",
    type: "text",
    maxlength: 140,
    placeholder: "Resumí tu duda en una frase corta...",
    required: true,
  });
  const inputDetalle = h("textarea", {
    id: "duda-detalle",
    name: "detalle",
    rows: 3,
    maxlength: 2000,
    placeholder: "Contá qué estabas haciendo, qué esperabas ver y qué pasó...",
    required: true,
  });
  const btnPublicar = h("button", { type: "submit" }, "Publicar duda");

  const formNueva = h(
    "form",
    { class: "card dudas-form" },
    h("strong", {}, "Abrir una duda nueva"),
    h("div", { class: "dudas-form-grid" },
      h("div", {},
        h("label", { for: "duda-clase" }, "Clase"),
        selectClase),
      h("div", {},
        h("label", { for: "duda-titulo" }, "Título (hasta 140 caracteres)"),
        inputTitulo)),
    h("label", { for: "duda-detalle" }, "Detalle"),
    inputDetalle,
    formErr,
    h("div", { class: "row between dudas-form-actions" },
      h("span", { class: "muted small-note" }, "Tu nombre aparece junto a la pregunta para que puedan ayudarte."),
      btnPublicar)
  );

  formNueva.addEventListener("submit", async (e) => {
    e.preventDefault();
    formErr.textContent = "";
    const clase = selectClase.value;
    const titulo = inputTitulo.value.trim();
    const detalle = inputDetalle.value.trim();
    if (!titulo) { formErr.textContent = "Escribí un título para la duda."; return; }
    if (!detalle) { formErr.textContent = "Contá un poco más en el detalle."; return; }
    btnPublicar.disabled = true;
    try {
      const creada = await crearDuda({ clase, titulo, detalle });
      inputTitulo.value = "";
      inputDetalle.value = "";
      if (creada && creada.id) abiertas.add(creada.id);
      await cargar();
    } catch (ex) {
      formErr.textContent = ex.message;
    } finally {
      btnPublicar.disabled = false;
    }
  });

  // Barra de filtros por clase y estado
  function renderFiltros() {
    const claseBtns = ["", ...CLASES].map((val) => {
      const activo = filtroClase === val;
      return h("button", {
        type: "button",
        class: "ghost dudas-pill" + (activo ? " is-active" : ""),
        "aria-pressed": String(activo),
        onclick: () => {
          filtroClase = val;
          renderFiltros();
          cargar();
        },
      }, val || "Todas");
    });

    const estadoBtns = ESTADOS.map((st) => {
      const activo = filtroEstado === st.value;
      return h("button", {
        type: "button",
        class: "ghost dudas-pill" + (activo ? " is-active" : ""),
        "aria-pressed": String(activo),
        onclick: () => {
          filtroEstado = st.value;
          renderFiltros();
          cargar();
        },
      }, st.label);
    });

    filtrosWrap.replaceChildren(
      h("div", { class: "dudas-filtro-grupo" },
        h("span", { class: "dudas-filtro-label" }, "Clase"),
        h("div", { class: "row dudas-pills" }, claseBtns)),
      h("div", { class: "dudas-filtro-grupo" },
        h("span", { class: "dudas-filtro-label" }, "Estado"),
        h("div", { class: "row dudas-pills" }, estadoBtns))
    );
  }

  // Render recursivo de una respuesta y sus sub-respuestas infinitas
  function renderRespuesta(nodo, d, puedeResolver, cardErr, profundidad = 0) {
    const subFormSlot = h("div", { class: "duda-subform-slot" });
    let formAbierto = false;

    const btnResponder = h("button", {
      type: "button",
      class: "ghost dudas-btn-xs",
      onclick: () => {
        formAbierto = !formAbierto;
        btnResponder.textContent = formAbierto ? "Cancelar" : "Responder";
        if (!formAbierto) {
          subFormSlot.replaceChildren();
          return;
        }
        const subInput = h("textarea", {
          rows: 2,
          maxlength: 2000,
          placeholder: `Responder a ${nodo.autor}...`,
          required: true,
        });
        const subErr = h("p", { class: "error" });
        const subBtn = h("button", { type: "submit", class: "dudas-btn-xs" }, "Enviar respuesta");
        const subForm = h("form", { class: "duda-subresp-form" },
          subInput,
          subErr,
          h("div", { class: "row between" },
            h("span", { class: "muted small-note" }, `Respondiendo a ${nodo.autor}`),
            subBtn)
        );
        subForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          subErr.textContent = "";
          const cuerpo = subInput.value.trim();
          if (!cuerpo) { subErr.textContent = "Escribí una respuesta antes de enviar."; return; }
          subBtn.disabled = true;
          try {
            await crearRespuesta(d.id, cuerpo, nodo.id);
            abiertas.add(d.id);
            await cargar();
          } catch (ex) {
            subErr.textContent = ex.message;
            subBtn.disabled = false;
          }
        });
        subFormSlot.replaceChildren(subForm);
        subInput.focus();
      },
    }, "Responder");

    const btnSolucion = puedeResolver && !nodo.es_solucion
      ? h("button", {
          type: "button",
          class: "ghost dudas-btn-xs",
          onclick: async (e) => {
            const btn = e.currentTarget;
            cardErr.textContent = "";
            btn.disabled = true;
            try {
              abiertas.add(d.id);
              await resolverDuda(d.id, { resuelta: true, respuesta_id: nodo.id });
              await cargar();
            } catch (ex) {
              cardErr.textContent = ex.message;
              btn.disabled = false;
            }
          },
        }, "Marcar como solución")
      : [];

    const hijasWrap = nodo.hijas.length
      ? h(
          "div",
          { class: "duda-subrespuestas" + (profundidad >= 4 ? " is-profundo" : "") },
          nodo.hijas.map((hija) => renderRespuesta(hija, d, puedeResolver, cardErr, profundidad + 1))
        )
      : [];

    const paridad = profundidad % 2 === 0 ? "is-par" : "is-impar";
    return h(
      "div",
      { class: `duda-respuesta ${paridad}` + (nodo.es_solucion ? " es-solucion" : "") },
      h("div", { class: "row between dudas-resp-head" },
        h("div", { class: "row dudas-meta" },
          h("strong", {}, nodo.autor),
          nodo.es_solucion ? h("span", { class: "badge ok" }, "✓ Solución") : [],
          h("span", { class: "muted small-note" }, formatFecha(nodo.created_at))),
        h("div", { class: "row dudas-resp-actions" }, btnResponder, btnSolucion)),
      h("p", { class: "duda-cuerpo" }, nodo.cuerpo),
      subFormSlot,
      hijasWrap
    );
  }

  // Tarjeta individual de una duda
  function renderDuda(d) {
    const puedeResolver = d.user_id === me.id || me.role === "admin";
    const respuestas = Array.isArray(d.respuestas) ? d.respuestas : [];
    const arbol = armarArbolRespuestas(respuestas);
    const cardErr = h("p", { class: "error" });

    const btnEstado = puedeResolver
      ? h("button", {
          type: "button",
          class: d.resuelta ? "ghost dudas-btn-sm" : "dudas-btn-sm",
          onclick: async (e) => {
            const btn = e.currentTarget;
            cardErr.textContent = "";
            btn.disabled = true;
            try {
              await resolverDuda(d.id, { resuelta: !d.resuelta });
              await cargar();
            } catch (ex) {
              cardErr.textContent = ex.message;
              btn.disabled = false;
            }
          },
        }, d.resuelta ? "Reabrir duda" : "Marcar como resuelta")
      : [];

    const respNodes = arbol.length
      ? arbol.map((nodo) => renderRespuesta(nodo, d, puedeResolver, cardErr, 0))
      : [h("p", { class: "muted small-note" }, "Todavía no hay respuestas. ¡Sumá la primera abajo!")];

    const respInput = h("textarea", {
      rows: 2,
      maxlength: 2000,
      placeholder: "Escribí una respuesta para ayudar...",
      required: true,
    });
    const respErr = h("p", { class: "error" });
    const respBtn = h("button", { type: "submit", class: "dudas-btn-sm" }, "Responder");
    const respForm = h("form", { class: "duda-resp-form" },
      respInput,
      respErr,
      h("div", { class: "row between" },
        h("span", { class: "muted small-note" }, `Respondiendo como ${me.name}`),
        respBtn)
    );

    respForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      respErr.textContent = "";
      const cuerpo = respInput.value.trim();
      if (!cuerpo) { respErr.textContent = "Escribí una respuesta antes de enviar."; return; }
      respBtn.disabled = true;
      try {
        await crearRespuesta(d.id, cuerpo, null);
        abiertas.add(d.id);
        await cargar();
      } catch (ex) {
        respErr.textContent = ex.message;
        respBtn.disabled = false;
      }
    });

    const details = h("details", { class: "duda-respuestas", open: abiertas.has(d.id) },
      h("summary", {},
        respuestas.length === 1 ? "Ver 1 respuesta" : `Respuestas (${respuestas.length})`),
      h("div", { class: "duda-respuestas-body" }, respNodes, respForm)
    );
    details.addEventListener("toggle", () => {
      if (details.open) abiertas.add(d.id);
      else abiertas.delete(d.id);
    });

    return h("article", { class: "card duda-card " + (d.resuelta ? "is-resuelta" : "is-abierta") },
      h("div", { class: "row between dudas-card-head" },
        h("div", { class: "row dudas-meta" },
          h("span", { class: "badge dudas-clase" }, d.clase),
          h("span", { class: "badge " + (d.resuelta ? "ok" : "duda-estado-abierta") },
            d.resuelta ? "✓ Resuelta" : "Abierta"),
          h("span", { class: "muted small-note" }, `${d.autor} · ${formatFecha(d.created_at)}`)),
        btnEstado),
      h("h3", { class: "duda-titulo" }, d.titulo),
      h("p", { class: "duda-detalle" }, d.detalle),
      cardErr,
      details
    );
  }

  async function cargar() {
    errGlobal.textContent = "";
    try {
      const dudas = await listarDudas();
      const cantAbiertas = dudas.filter((d) => !d.resuelta).length;
      const cantResueltas = dudas.length - cantAbiertas;
      resumen.textContent = `${dudas.length} ${dudas.length === 1 ? "duda" : "dudas"} (${cantAbiertas} abiertas · ${cantResueltas} resueltas)`;

      if (!dudas.length) {
        const hayFiltro = Boolean(filtroClase || filtroEstado);
        lista.replaceChildren(
          h("div", { class: "card dudas-vacio" },
            h("strong", {}, hayFiltro ? "No hay dudas con estos filtros" : "Todavía no hay dudas publicadas"),
            h("p", { class: "muted small-note" },
              hayFiltro
                ? "Probá limpiar los filtros de clase o estado para ver el resto."
                : "Usá el formulario de arriba para abrir la primera pregunta del curso."))
        );
        return;
      }

      lista.replaceChildren(...dudas.map(renderDuda));
    } catch (ex) {
      errGlobal.textContent = ex.message;
    }
  }

  const avisoMuestra = modoMuestra
    ? h("div", { class: "card warn dudas-muestra" },
        h("strong", {}, "Vista previa con datos de muestra"),
        h("p", { class: "muted small-note" }, "El backend de dudas todavía no está cargado en esta rama. Apenas se integre, esta pantalla usará la API real automáticamente."))
    : [];

  renderFiltros();
  root.replaceChildren(
    h("p", { class: "kicker" }, "Foro del curso"),
    h("h1", {}, feature.title),
    h("p", { class: "muted" }, feature.description),
    avisoMuestra,
    formNueva,
    filtrosWrap,
    resumen,
    errGlobal,
    lista
  );
  await cargar();
}
