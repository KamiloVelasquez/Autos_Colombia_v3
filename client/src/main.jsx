import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Car,
  LayoutDashboard,
  ArrowRightLeft,
  Users,
  Wallet,
  Grid2X2,
  LogOut,
  Shield,
  ParkingCircle,
  Printer,
  Plus,
  Search,
  KeyRound,
} from "lucide-react";
import "./style.css";
const money = (n) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(n);
const date = (s) =>
  s
    ? new Date(s.replace(" ", "T") + "Z").toLocaleString("es-CO", {
        timeZone: "America/Bogota",
      })
    : "—";
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
async function api(path, body, method) {
  const r = await fetch("/api" + path, {
    method: method || (body ? "POST" : "GET"),
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json();
  if (!r.ok)
    throw new Error(d.error || "No fue posible completar la solicitud.");
  return d;
}
function App() {
  const [user, setUser] = useState(null),
    [loading, setLoading] = useState(true),
    [page, setPage] = useState("Panel"),
    [data, setData] = useState({
      spaces: [],
      vehicles: [],
      clients: [],
      types: [],
      memberships: [],
      payments: [],
      movements: { rows: [], total: 0 },
      present: { rows: [] },
      users: [],
    }),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [modal, setModal] = useState(null),
    [busy, setBusy] = useState(false),
    [plate, setPlate] = useState(""),
    [check, setCheck] = useState(null),
    [selectedSpace, setSelectedSpace] = useState(""),
    [receipt, setReceipt] = useState(null),
    [filters, setFilters] = useState({}),
    [search, setSearch] = useState(""),
    [mode, setMode] = useState("HORA"),
    [exitQuote, setExitQuote] = useState(null),
    [payMethod, setPayMethod] = useState("EFECTIVO"),
    [payReference, setPayReference] = useState("");
  const [confirmation, setConfirmation] = useState(null),
    [userSearch, setUserSearch] = useState("");
  const [forgotPassword, setForgotPassword] = useState(false);
  const isAdmin = user?.role === "ADMINISTRADOR";
  async function refresh(u = user) {
    if (!u) return;
    const endpoints = [
      "present",
      "spaces",
      "vehicles",
      "clients",
      "types",
      "memberships",
      "payments",
      "movements",
    ];
    if (u.role === "ADMINISTRADOR") endpoints.push("users");
    const values = await Promise.all(
      endpoints.map((e) =>
        api(
          "/" +
            (e === "present" ? "movements?status=EN_CURSO" : e) +
            (e === "movements" ? "?" + new URLSearchParams(filters) : ""),
        ),
      ),
    );
    setData(Object.fromEntries(endpoints.map((e, i) => [e, values[i]])));
  }
  useEffect(() => {
    api("/me")
      .then((u) => {
        setUser(u);
        return refresh(u);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (user) refresh().catch((e) => setError(e.message));
  }, [filters]);
  useEffect(() => {
    if (!user) return;
    const timer = setInterval(
      () => refresh().catch((e) => setError(e.message)),
      15000,
    );
    return () => clearInterval(timer);
  }, [user, filters]);
  async function run(fn, success) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      if (success) setNotice(success);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function login(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    await run(async () => {
      const u = await api("/login", fields);
      setUser(u);
      await refresh(u);
    });
  }
  async function save(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    await run(
      async () => {
        await api(modal.path, body, modal.method);
        setModal(null);
        await refresh();
      },
      modal.path === "/me/password"
        ? "Contraseña cambiada correctamente."
        : "Registro guardado correctamente.",
    );
  }
  async function voidRecord(kind, id) {
    const reason = prompt(
      "Escribe el motivo de la anulación. El registro se conserva para auditoría.",
    );
    if (!reason) return;
    await run(async () => {
      await api(`/${kind}/${id}/void`, { reason });
      await refresh();
    }, "Anulación registrada.");
  }
  async function showReceipt(id) {
    setReceipt(await api("/movements/" + id));
  }
  const occupied = data.spaces.filter((s) => s.state === "OCUPADA").length,
    available = data.spaces.filter((s) => s.state === "DISPONIBLE").length;
  const currentPayments = data.payments.filter(
    (p) => p.status === "REGISTRADO" && p.period === today().slice(0, 7),
  );
  const nav = [
    ["Panel", LayoutDashboard],
    ["Entradas y salidas", ArrowRightLeft],
    ["Celdas", Grid2X2],
    ["Clientes", Users],
    ["Vehículos", Car],
    ["Mensualidades", Wallet],
    ["Pagos", Wallet],
    ["Historial", ArrowRightLeft],
    ...(isAdmin
      ? [
          ["Usuarios", Shield],
          ["Tarifas", Wallet],
        ]
      : []),
  ];
  const field = (name, label, type = "text", options = null) => ({
    name,
    label,
    type,
    options,
  });
  const choose = (items, label) =>
    items.map((x) => ({ value: x.id, label: label(x) }));
  const addButtons = {
    Clientes: () =>
      setModal({
        title: "Registrar cliente",
        path: "/clients",
        fields: [
          field("name", "Nombre completo"),
          field("document", "Documento"),
          field("phone", "Teléfono"),
        ],
      }),
    Vehículos: () =>
      setModal({
        title: "Registrar vehículo",
        path: "/vehicles",
        fields: [
          field("plate", "Placa"),
          field(
            "client_id",
            "Cliente",
            "select",
            choose(
              data.clients.filter((x) => x.active),
              (x) => x.name,
            ),
          ),
          field(
            "type_id",
            "Tipo",
            "select",
            choose(data.types, (x) => x.name),
          ),
        ],
      }),
    Celdas: () =>
      setModal({
        title: "Agregar celda",
        path: "/spaces",
        fields: [
          field("code", "Código de celda"),
          field(
            "type_id",
            "Tipo",
            "select",
            choose(data.types, (x) => x.name),
          ),
        ],
      }),
    Mensualidades: () =>
      setModal({
        title: "Crear mensualidad",
        path: "/memberships",
        fields: [
          field(
            "vehicle_id",
            "Vehículo",
            "select",
            choose(
              data.vehicles.filter((x) => x.active),
              (x) => `${x.plate} · ${x.client_name}`,
            ),
          ),
          field("period", "Mes calendario", "month"),
        ],
      }),
    Pagos: () =>
      setModal({
        title: "Registrar pago recibido",
        path: "/payments",
        note: "Registra dinero recibido por fuera de esta aplicación. No se realiza ningún cargo bancario. Se registra el saldo completo de la mensualidad.",
        fields: [
          field(
            "membership_id",
            "Mensualidad pendiente",
            "select",
            choose(
              data.memberships.filter((x) => Number(x.paid) < x.amount),
              (x) =>
                `${x.plate} · ${x.period} · ${money(x.amount - Number(x.paid))}`,
            ),
          ),
          field(
            "method",
            "Medio de pago",
            "select",
            ["EFECTIVO", "TRANSFERENCIA", "TARJETA"].map((x) => ({
              value: x,
              label: x,
            })),
          ),
          {
            ...field("reference", "Referencia (obligatoria salvo efectivo)"),
            optional: true,
          },
        ],
      }),
    Usuarios: () =>
      setModal({
        title: "Crear usuario",
        path: "/users",
        fields: [
          field("name", "Nombre"),
          field("username", "Usuario"),
          field(
            "password",
            "Contraseña (mín. 12 caracteres, máx. 72 bytes)",
            "password",
          ),
          field(
            "role",
            "Rol",
            "select",
            ["OPERADOR", "ADMINISTRADOR"].map((x) => ({ value: x, label: x })),
          ),
        ],
      }),
    Tarifas: () =>
      setModal({
        title: "Agregar tipo de vehículo",
        path: "/types",
        fields: [
          field("name", "Tipo"),
          field("monthly_rate", "Tarifa mensual en COP", "number"),
          field("hourly_rate", "Tarifa por hora en COP", "number"),
        ],
      }),
  };
  const inlineEditor = ["Usuarios", "Celdas"].includes(page);
  const badge = (value) => (
    <span
      className={
        "badge " +
        (["DISPONIBLE", "REGISTRADO", "FINALIZADO", "ACTIVO"].includes(value)
          ? "green"
          : ["ANULADO", "INACTIVA", "INACTIVO"].includes(value)
            ? "red"
            : "blue")
      }
    >
      {value.replaceAll("_", " ")}
    </span>
  );
  function table(headers, rows) {
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((r, i) => (
                <tr key={i}>
                  {r.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={headers.length} className="empty">
                  No hay registros para mostrar.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }
  if (loading) return <div className="loading">Preparando Autos Colombia…</div>;
  if (!user)
    return (
      <div className="login">
        <section className="login-brand">
          <ParkingCircle size={62} />
          <h1>
            El control de tu
            <br />
            parqueadero,
            <br />
            <em>en un solo lugar.</em>
          </h1>
          <p>
            Entradas, celdas y mensualidades.
            <br />
            Una operación clara de principio a fin.
          </p>
          <small>AUTOS COLOMBIA · GESTIÓN DE PARQUEADERO</small>
        </section>
        <section className="login-form">
          {forgotPassword ? (
            <>
              <h2>Recuperar contraseña</h2>
              <p>
                Comunícate con un administrador autorizado para restablecer tu
                cuenta. La recuperación debe realizarse desde{" "}
                <strong>Usuarios → Contraseña</strong>.
              </p>
              <div className="recovery-note">
                Por seguridad, este acceso no genera contraseñas temporales ni
                solicita datos sensibles por correo.
              </div>
              <button
                type="button"
                className="secondary"
                onClick={() => setForgotPassword(false)}
              >
                Volver al inicio de sesión
              </button>
            </>
          ) : (
            <>
              <h2>Bienvenido de nuevo</h2>
              <p>Ingresa con tu cuenta de administrador u operador.</p>
              <form onSubmit={login}>
                <label>
                  Usuario
                  <input name="username" required autoComplete="username" />
                </label>
                <label>
                  Contraseña
                  <input
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                  />
                </label>
                {error && (
                  <div role="alert" className="alert error">
                    {error}
                  </div>
                )}
                <button disabled={busy}>Iniciar sesión →</button>
              </form>
              <button
                type="button"
                className="text-button recovery-link"
                onClick={() => {
                  setError("");
                  setForgotPassword(true);
                }}
              >
                ¿Olvidaste tu contraseña?
              </button>
            </>
          )}
          <small>Acceso exclusivo al personal autorizado.</small>
        </section>
      </div>
    );
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <ParkingCircle size={38} />
          <div>
            AUTOS<span>COLOMBIA</span>
          </div>
        </div>
        <small className="nav-label">ADMINISTRACIÓN DEL PARQUEADERO</small>
        <nav>
          {nav.map(([n, Icon]) => (
            <button
              key={n}
              className={page === n ? "active" : ""}
              onClick={() => {
                setPage(n);
                setModal(null);
                setConfirmation(null);
                setSearch("");
                setError("");
                setNotice("");
              }}
            >
              <Icon size={19} />
              {n}
            </button>
          ))}
        </nav>
        <div className="profile">
          <div className="avatar">{user.name[0]}</div>
          <div>
            <strong>{user.name}</strong>
            <small>{user.role}</small>
          </div>
          <button
            aria-label="Cambiar contraseña"
            title="Cambiar contraseña"
            onClick={() =>
              setModal({
                title: "Cambiar mi contraseña",
                path: "/me/password",
                method: "PUT",
                fields: [
                  field("current_password", "Contraseña actual", "password"),
                  field(
                    "new_password",
                    "Nueva contraseña (mín. 12 caracteres, máx. 72 bytes)",
                    "password",
                  ),
                  field(
                    "confirm_password",
                    "Confirmar nueva contraseña",
                    "password",
                  ),
                ],
              })
            }
          >
            <KeyRound size={18} />
          </button>
          <button
            aria-label="Cerrar sesión"
            onClick={() =>
              run(async () => {
                await api("/logout", {});
                setUser(null);
              })
            }
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      <main>
        <header>
          <div>
            <small>OPERACIÓN LOCAL · BOGOTÁ</small>
            <h1>{page}</h1>
          </div>
          <span className="date">
            {new Date().toLocaleDateString("es-CO", {
              dateStyle: "long",
              timeZone: "America/Bogota",
            })}
          </span>
        </header>
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="alert success" role="status">
            {notice}
          </div>
        )}
        {page === "Panel" && (
          <>
            <div className="welcome">
              <div>
                <span className="eyebrow">TU OPERACIÓN, AL DÍA</span>
                <h2>Cada espacio cuenta.</h2>
                <p>
                  Consulta la ocupación y gestiona los movimientos del
                  parqueadero.
                </p>
                <button onClick={() => setPage("Entradas y salidas")}>
                  Registrar movimiento →
                </button>
              </div>
              <Car size={130} strokeWidth={1} />
            </div>
            <div className="stats">
              <article>
                <span>Celdas disponibles</span>
                <strong>{available}</strong>
                <small>Listas para recibir un vehículo</small>
              </article>
              <article>
                <span>Vehículos dentro</span>
                <strong>{occupied}</strong>
                <small>Movimientos en curso</small>
              </article>
              <article>
                <span>Capacidad activa</span>
                <strong>{data.spaces.filter((s) => s.active).length}</strong>
                <small>Carros y motos</small>
              </article>
              <article>
                <span>Pagado · periodo actual</span>
                <strong className="money">
                  {money(currentPayments.reduce((s, p) => s + p.amount, 0))}
                </strong>
                <small>Pagos registrados, sin anulados</small>
              </article>
            </div>
            <section className="card">
              <div className="section-title">
                <h2>Disponibilidad de celdas</h2>
                <button className="secondary" onClick={() => setPage("Celdas")}>
                  Ver todas →
                </button>
              </div>
              <div className="space-grid">
                {data.spaces.slice(0, 20).map((s) => (
                  <div key={s.id} className={"space " + s.state}>
                    <Car size={24} />
                    <strong>{s.code}</strong>
                    <small>{s.plate || s.type_name}</small>
                  </div>
                ))}
              </div>
            </section>
            <section className="card">
              <h2>Vehículos presentes</h2>
              {table(
                ["Placa", "Tipo", "Celda", "Entrada", "Permanencia"],
                data.present.rows.map((m) => [
                  m.plate,
                  m.type_name,
                  m.space_code,
                  date(m.entry_at),
                  `${m.minutes} min`,
                ]),
              )}
              <p>
                Hasta 50 registros; usa el historial para filtrar y paginar.
              </p>
            </section>
          </>
        )}
        {page === "Entradas y salidas" && (
          <section className="card operation">
            <h2>Registrar un movimiento</h2>
            <p>
              Valida la placa antes de confirmar el ingreso. Para la salida,
              escribe la placa y confirma.
            </p>
            <label>
              Modalidad de ingreso
              <select
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value);
                  setCheck(null);
                }}
              >
                <option value="HORA">Por horas · hora iniciada completa</option>
                <option value="MENSUALIDAD">Mensualidad</option>
              </select>
            </label>
            <label>
              Placa del vehículo
              <input
                className="plate-input"
                value={plate}
                onChange={(e) => {
                  setPlate(e.target.value.toUpperCase());
                  setCheck(null);
                  setExitQuote(null);
                }}
                placeholder="ABC123"
                maxLength={6}
              />
            </label>
            <div className="actions">
              <button
                disabled={busy || !plate}
                onClick={() =>
                  run(async () => {
                    const c = await api(
                      "/entry-check/" +
                        encodeURIComponent(plate) +
                        "?mode=" +
                        mode,
                    );
                    setExitQuote(null);
                    setCheck(c);
                    setSelectedSpace(String(c.spaces[0]?.id || ""));
                  })
                }
              >
                <Search size={17} />
                Validar ingreso
              </button>
              <button
                className="secondary"
                disabled={busy || !plate}
                onClick={() =>
                  run(async () => {
                    setCheck(null);
                    setExitQuote(
                      await api("/exit-check/" + encodeURIComponent(plate)),
                    );
                  })
                }
              >
                Consultar salida
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  setModal({
                    title: "Registrar visitante por horas",
                    path: "/visitors",
                    fields: [
                      { ...field("plate", "Placa"), value: plate },
                      field(
                        "type_id",
                        "Tipo",
                        "select",
                        choose(data.types, (x) => x.name),
                      ),
                    ],
                  })
                }
              >
                Nuevo visitante
              </button>
            </div>
            {exitQuote && (
              <div className="entry-result">
                <h3>Salida de {plate}</h3>
                <p>
                  {exitQuote.billing_mode === "HORA"
                    ? `${exitQuote.hours} hora(s) iniciada(s) · ${money(exitQuote.amount)}`
                    : "Mensualidad · sin cobro adicional"}
                </p>
                {exitQuote.billing_mode === "HORA" && (
                  <>
                    <p>
                      Confirma solo después de recibir el pago. No procesa
                      cargos bancarios.
                    </p>
                    <label>
                      Medio de pago
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value)}
                      >
                        {["EFECTIVO", "TRANSFERENCIA", "TARJETA"].map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                    {payMethod !== "EFECTIVO" && (
                      <label>
                        Referencia
                        <input
                          value={payReference}
                          onChange={(e) => setPayReference(e.target.value)}
                        />
                      </label>
                    )}
                  </>
                )}
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const m = await api("/exits", {
                        plate,
                        method: payMethod,
                        reference: payReference,
                        expected_amount: exitQuote.amount,
                      });
                      setExitQuote(null);
                      setPlate("");
                      setPayReference("");
                      await refresh();
                      await showReceipt(m.id);
                    }, "Salida registrada y celda liberada.")
                  }
                >
                  Confirmar pago y salida
                </button>
              </div>
            )}
            {check && (
              <div className="entry-result">
                <h3>
                  {check.vehicle.plate} ·{" "}
                  {check.vehicle.client_name || "Visitante"}
                </h3>
                <p>
                  {check.vehicle.type_name} ·{" "}
                  {check.vehicle.billing_mode === "HORA"
                    ? `${money(check.vehicle.hourly_rate)} por hora iniciada`
                    : `Mensualidad pagada: ${check.vehicle.period}`}
                </p>
                {check.vehicle.warning && (
                  <div className="alert">
                    La mensualidad vence en {check.vehicle.days} días.
                  </div>
                )}
                <label>
                  Celda disponible
                  <select
                    value={selectedSpace}
                    onChange={(e) => setSelectedSpace(e.target.value)}
                  >
                    {check.spaces.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code}
                      </option>
                    ))}
                  </select>
                </label>
                {!check.spaces.length ? (
                  <p>No hay celdas compatibles disponibles.</p>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const m = await api("/entries", {
                          plate,
                          space_id: selectedSpace,
                          mode,
                        });
                        setCheck(null);
                        setPlate("");
                        await refresh();
                        await showReceipt(m.id);
                      }, "Entrada registrada correctamente.")
                    }
                  >
                    Confirmar entrada
                  </button>
                )}
              </div>
            )}
          </section>
        )}
        {[
          "Clientes",
          "Vehículos",
          "Celdas",
          "Mensualidades",
          "Pagos",
          "Usuarios",
          "Tarifas",
        ].includes(page) && (
          <div className="section-title">
            <p>
              {page === "Pagos"
                ? "Registro de pagos recibidos · no procesa cargos bancarios"
                : "Administra los registros y consulta su estado."}
            </p>
            {(isAdmin || ["Mensualidades", "Pagos"].includes(page)) && (
              <button onClick={addButtons[page]}>
                <Plus size={18} />
                {page === "Usuarios"
                  ? "Nuevo usuario"
                  : page === "Celdas"
                    ? "Nueva celda"
                    : "Nuevo registro"}
              </button>
            )}
          </div>
        )}
        {page === "Celdas" && (
          <section className="card">
            <div className="legend">
              {badge("DISPONIBLE")}
              {badge("OCUPADA")}
              {badge("INACTIVA")}
            </div>
            <div className="space-grid">
              {data.spaces.map((s) => (
                <div key={s.id} className={"space " + s.state}>
                  <Car />
                  <strong>{s.code}</strong>
                  <small>{s.plate || s.type_name}</small>
                  {s.state === "OCUPADA" && (
                    <small>
                      Edición y desactivación bloqueadas mientras esté ocupada.
                    </small>
                  )}
                  {isAdmin && s.state !== "OCUPADA" && (
                    <>
                      <button
                        className="text-button"
                        onClick={() =>
                          setModal({
                            title: "Editar celda",
                            path: "/spaces/" + s.id,
                            method: "PUT",
                            fields: [
                              {
                                ...field("code", "Código de celda"),
                                value: s.code,
                              },
                              {
                                ...field(
                                  "type_id",
                                  "Tipo",
                                  "select",
                                  choose(data.types, (x) => x.name),
                                ),
                                value: s.type_id,
                              },
                            ],
                          })
                        }
                      >
                        Editar
                      </button>
                      <button
                        className="text-button"
                        onClick={() => {
                          setError("");
                          setConfirmation({
                            title:
                              (s.active ? "Desactivar" : "Activar") + " celda",
                            label: s.code,
                            path: "/spaces/" + s.id,
                            active: !s.active,
                            note: "Solo se permite modificar la disponibilidad de una celda vacía. El historial se conserva.",
                          });
                        }}
                      >
                        {s.active ? "Desactivar" : "Activar"}
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
        {page === "Clientes" &&
          table(
            ["Nombre", "Documento", "Teléfono", "Estado", "Acciones"],
            data.clients.map((c) => [
              c.name,
              c.document,
              c.phone,
              badge(c.active ? "DISPONIBLE" : "INACTIVA"),
              isAdmin && (
                <button
                  className="text-button"
                  onClick={() =>
                    setModal({
                      title: "Editar cliente",
                      path: "/clients/" + c.id,
                      method: "PUT",
                      fields: [
                        { ...field("name", "Nombre"), value: c.name },
                        { ...field("phone", "Teléfono"), value: c.phone },
                        field("active", "Estado", "select", [
                          { value: 1, label: "Activo" },
                          { value: "", label: "Inactivo" },
                        ]),
                      ],
                    })
                  }
                >
                  Editar
                </button>
              ),
            ]),
          )}
        {page === "Vehículos" &&
          table(
            ["Placa", "Cliente", "Tipo", "Tarifa mensual", "Estado", "Acción"],
            data.vehicles.map((v) => [
              <strong>{v.plate}</strong>,
              v.client_name || "Visitante",
              v.type_name,
              money(v.monthly_rate),
              badge(v.active ? "DISPONIBLE" : "INACTIVA"),
              isAdmin && (
                <>
                  <button
                    className="text-button"
                    onClick={() =>
                      setModal({
                        title: "Asociar cliente al vehículo",
                        path: "/vehicles/" + v.id,
                        method: "PUT",
                        fields: [
                          field(
                            "client_id",
                            "Cliente",
                            "select",
                            choose(
                              data.clients.filter((c) => c.active),
                              (c) => c.name,
                            ),
                          ),
                          {
                            ...field("active", "Estado", "select", [
                              { value: 1, label: "Activo" },
                              { value: "", label: "Inactivo" },
                            ]),
                            value: v.active ? 1 : "",
                          },
                        ],
                      })
                    }
                  >
                    Asociar cliente
                  </button>
                  <button
                    className="text-button"
                    onClick={() =>
                      run(async () => {
                        if (!v.client_id)
                          throw new Error(
                            "Asocia este visitante a un cliente antes de modificarlo.",
                          );
                        await api(
                          "/vehicles/" + v.id,
                          { client_id: v.client_id, active: !v.active },
                          "PUT",
                        );
                        await refresh();
                      })
                    }
                  >
                    {v.active ? "Desactivar" : "Activar"}
                  </button>
                </>
              ),
            ]),
          )}
        {page === "Mensualidades" &&
          table(
            ["Placa", "Cliente", "Periodo", "Valor", "Pagado", "Saldo"],
            data.memberships.map((m) => [
              m.plate,
              m.client_name,
              m.period,
              money(m.amount),
              money(m.paid),
              money(m.amount - Number(m.paid)),
            ]),
          )}
        {page === "Pagos" &&
          table(
            [
              "N.º",
              "Placa / periodo",
              "Fecha",
              "Medio",
              "Valor",
              "Referencia",
              "Estado",
              "Acciones",
            ],
            data.payments.map((p) => [
              `${p.kind} ${p.id}`,
              `${p.plate} · ${p.period}`,
              date(p.created_at),
              p.method,
              money(p.amount),
              p.reference || "—",
              badge(p.status),
              <React.Fragment key={p.id}>
                <button className="text-button" onClick={() => run(async () => {
                  if (p.kind === "MENSUALIDAD") setReceipt(await api("/payments/" + p.id + "/receipt"));
                  else await showReceipt(p.id);
                })}>Comprobante</button>
                {isAdmin && p.status === "REGISTRADO" && (
                <button
                  className="text-button danger"
                  onClick={() =>
                    voidRecord(
                      p.kind === "HORA" ? "movements" : "payments",
                      p.id,
                    )
                  }
                >
                  Anular
                </button>
              )}
              </React.Fragment>,
            ]),
          )}
        {page === "Usuarios" && isAdmin && (
          <section className="card">
            <h2>Gestión de usuarios</h2>
            <p>Crea cuentas y administra sus datos, roles y acceso.</p>
            <label>
              Buscar por nombre o usuario
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Buscar usuario"
              />
            </label>
          </section>
        )}
        {page === "Usuarios" &&
          isAdmin &&
          table(
            ["Nombre", "Usuario", "Rol", "Estado", "Acciones"],
            (data.users || [])
              .filter((u) =>
                (u.name + " " + u.username)
                  .toLowerCase()
                  .includes(userSearch.toLowerCase()),
              )
              .map((u) => [
                u.name,
                u.username,
                u.role,
                badge(u.active ? "ACTIVO" : "INACTIVO"),
                u.id === user.id ? (
                  <small>
                    Tu cuenta actual · las acciones se gestionan desde otro
                    administrador.
                  </small>
                ) : (
                  <div className="actions">
                    <button
                      className="text-button"
                      onClick={() =>
                        setModal({
                          title: "Editar usuario",
                          path: "/users/" + u.id,
                          method: "PUT",
                          fields: [
                            { ...field("name", "Nombre"), value: u.name },
                            {
                              ...field("username", "Usuario"),
                              value: u.username,
                            },
                            {
                              ...field(
                                "role",
                                "Rol",
                                "select",
                                ["OPERADOR", "ADMINISTRADOR"].map((x) => ({
                                  value: x,
                                  label: x,
                                })),
                              ),
                              value: u.role,
                            },
                          ],
                        })
                      }
                    >
                      Editar
                    </button>
                    <button
                      className="text-button"
                      onClick={() => {
                        setError("");
                        setConfirmation({
                          title:
                            (u.active ? "Desactivar" : "Activar") + " usuario",
                          label: u.username,
                          path: "/users/" + u.id,
                          active: !u.active,
                          note: u.active
                            ? "No podrá iniciar sesión. Su historial no se elimina."
                            : "Podrá iniciar sesión nuevamente.",
                        });
                      }}
                    >
                      {u.active ? "Desactivar" : "Activar"}
                    </button>
                    <button
                      className="text-button"
                      onClick={() =>
                        setModal({
                          title: "Cambiar contraseña",
                          path: "/users/" + u.id,
                          method: "PUT",
                          fields: [
                            field(
                              "password",
                              "Nueva contraseña (mín. 12 caracteres, máx. 72 bytes)",
                              "password",
                            ),
                          ],
                        })
                      }
                    >
                      Contraseña
                    </button>
                  </div>
                ),
              ]),
          )}
        {page === "Tarifas" &&
          table(
            [
              "Tipo de vehículo",
              "Tarifa por mes calendario",
              "Hora iniciada",
              "Acción",
            ],
            data.types.map((t) => [
              t.name,
              money(t.monthly_rate),
              money(t.hourly_rate),
              <button
                className="text-button"
                onClick={() =>
                  setModal({
                    title: "Actualizar tarifa",
                    path: "/types/" + t.id,
                    method: "PUT",
                    note: "Se aplica a nuevas mensualidades e ingresos por horas. No altera importes históricos.",
                    fields: [
                      {
                        ...field(
                          "monthly_rate",
                          "Nueva tarifa en COP",
                          "number",
                        ),
                        value: t.monthly_rate,
                      },
                      {
                        ...field(
                          "hourly_rate",
                          "Tarifa por hora en COP",
                          "number",
                        ),
                        value: t.hourly_rate,
                      },
                    ],
                  })
                }
              >
                Editar
              </button>,
            ]),
          )}
        {page === "Historial" && (
          <>
            <section className="card filters">
              <label>
                Placa
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar placa"
                />
              </label>
              <label>
                Desde
                <input
                  type="date"
                  onChange={(e) =>
                    setFilters({ ...filters, from: e.target.value, page: 1 })
                  }
                />
              </label>
              <label>
                Hasta
                <input
                  type="date"
                  onChange={(e) =>
                    setFilters({ ...filters, to: e.target.value, page: 1 })
                  }
                />
              </label>
              <label>
                Estado
                <select
                  onChange={(e) =>
                    setFilters({ ...filters, status: e.target.value, page: 1 })
                  }
                >
                  <option value="">Todos</option>
                  {["EN_CURSO", "FINALIZADO", "ANULADO"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Celda
                <select
                  onChange={(e) =>
                    setFilters({
                      ...filters,
                      space_id: e.target.value,
                      page: 1,
                    })
                  }
                >
                  <option value="">Todas</option>
                  {data.spaces.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() =>
                  setFilters({ ...filters, plate: search, page: 1 })
                }
              >
                Buscar
              </button>
              <button className="secondary" onClick={() => window.print()}>
                <Printer size={17} />
                Imprimir página
              </button>
            </section>
            {table(
              [
                "Placa",
                "Celda",
                "Entrada",
                "Salida",
                "Permanencia",
                "Estado",
                "Acciones",
              ],
              data.movements.rows.map((m) => [
                m.plate,
                m.space_code,
                date(m.entry_at),
                date(m.exit_at),
                m.status === "ANULADO" ? "—" : `${m.minutes} min`,
                badge(m.status),
                <div className="actions">
                  <button
                    className="text-button"
                    onClick={() => run(() => showReceipt(m.id))}
                  >
                    Comprobante
                  </button>
                  {isAdmin && m.status !== "ANULADO" && (
                    <button
                      className="text-button danger"
                      onClick={() => voidRecord("movements", m.id)}
                    >
                      Anular
                    </button>
                  )}
                </div>,
              ]),
            )}
            <div className="pagination">
              <span>
                {data.movements.total} registros · página{" "}
                {data.movements.page || 1}
              </span>
              <button
                className="secondary"
                disabled={(data.movements.page || 1) <= 1}
                onClick={() =>
                  setFilters({
                    ...filters,
                    page: (data.movements.page || 1) - 1,
                  })
                }
              >
                Anterior
              </button>
              <button
                className="secondary"
                disabled={
                  (data.movements.page || 1) * 50 >= data.movements.total
                }
                onClick={() =>
                  setFilters({
                    ...filters,
                    page: (data.movements.page || 1) + 1,
                  })
                }
              >
                Siguiente
              </button>
            </div>
          </>
        )}

        {modal && (
          <div className={inlineEditor ? "inline-editor" : "overlay"}>
            <section className={inlineEditor ? "card" : "dialog"}>
              <div className="section-title">
                <h2>{modal.title}</h2>
                <button
                  className="close"
                  aria-label="Cerrar"
                  onClick={() => setModal(null)}
                >
                  ×
                </button>
              </div>
              {modal.note && <p>{modal.note}</p>}
              <form key={modal.path + modal.title} onSubmit={save}>
                {modal.fields.map((f) => (
                  <label key={f.name}>
                    {f.label}
                    {f.type === "select" ? (
                      <select
                        name={f.name}
                        required={!f.optional}
                        defaultValue={f.value}
                      >
                        {f.options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        name={f.name}
                        type={f.type}
                        required={!f.optional}
                        defaultValue={
                          f.value ||
                          (f.type === "month" ? today().slice(0, 7) : "")
                        }
                        min={f.type === "number" ? 1 : undefined}
                      />
                    )}
                  </label>
                ))}
                {error && <div className="alert error">{error}</div>}
                <div className="actions">
                  <button disabled={busy}>Guardar registro</button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => setModal(null)}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
        {confirmation && (
          <section
            className="card"
            role="region"
            aria-label="Confirmar cambio de estado"
          >
            <h2>{confirmation.title}</h2>
            <p>
              ¿Confirmas esta acción para <strong>{confirmation.label}</strong>?
            </p>
            <p>{confirmation.note}</p>
            {error && (
              <div role="alert" className="alert error">
                {error}
              </div>
            )}
            <div className="actions">
              <button
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setConfirmation(null);
                  setError("");
                }}
              >
                Cancelar
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api(
                      confirmation.path,
                      { active: confirmation.active },
                      "PUT",
                    );
                    setConfirmation(null);
                    await refresh();
                  }, "Estado actualizado correctamente.")
                }
              >
                Confirmar
              </button>
            </div>
          </section>
        )}
        <footer>
          Autos Colombia · Hora local: America/Bogota · Actualización cada 15
          segundos
        </footer>
      </main>

      {receipt && (
        <div className="overlay receipt-overlay">
          <section className="dialog receipt">
            <div className="section-title">
              <h2>Autos Colombia</h2>
              <button className="close" onClick={() => setReceipt(null)}>
                ×
              </button>
            </div>
            <p>Comprobante de {receipt.kind === "MENSUALIDAD" ? "mensualidad" : "movimiento"} #{receipt.id}</p>
            <h1>{receipt.plate}</h1>
            {receipt.kind === "MENSUALIDAD" ? <dl>
              <dt>Cliente</dt><dd>{receipt.client_name}</dd>
              <dt>Periodo</dt><dd>{receipt.period}</dd>
              <dt>Fecha</dt><dd>{date(receipt.created_at)}</dd>
              <dt>Operador</dt><dd>{receipt.operator_name}</dd>
              <dt>Total pagado</dt><dd>{money(receipt.amount)}</dd>
              <dt>Medio</dt><dd>{receipt.method}</dd>
              <dt>Referencia</dt><dd>{receipt.reference || "—"}</dd>
              <dt>Estado</dt><dd>{receipt.status}</dd>
              {receipt.status === "ANULADO" && <><dt>Motivo de anulación</dt><dd>{receipt.void_reason}</dd><dt>Fecha de anulación</dt><dd>{date(receipt.void_at)}</dd></>}
            </dl> : <dl>
              <dt>Cliente</dt>
              <dd>{receipt.client_name || "Visitante"}</dd>
              <dt>Celda</dt>
              <dd>{receipt.space_code}</dd>
              <dt>Entrada</dt>
              <dd>{date(receipt.entry_at)}</dd>
              <dt>Salida</dt>
              <dd>{date(receipt.exit_at)}</dd>
              <dt>Operador de entrada</dt>
              <dd>{receipt.entry_operator}</dd>
              <dt>Operador de salida</dt>
              <dd>{receipt.exit_operator || "—"}</dd>
              <dt>Modalidad</dt>
              <dd>{receipt.billing_mode}</dd>
              <dt>Tarifa por hora</dt>
              <dd>
                {receipt.hourly_rate ? money(receipt.hourly_rate) : "No aplica"}
              </dd>
              <dt>Horas cobradas</dt>
              <dd>{receipt.hours_charged ?? "Pendiente"}</dd>
              <dt>Total</dt>
              <dd>
                {receipt.amount == null
                  ? "Pendiente de salida"
                  : money(receipt.amount)}
              </dd>
              <dt>Medio de pago</dt>
              <dd>{receipt.payment_method || "No aplica"}</dd>
              <dt>Referencia</dt>
              <dd>{receipt.payment_reference || "—"}</dd>
              <dt>Estado</dt>
              <dd>{receipt.status}</dd>
            </dl>}
            <small>No es factura electrónica. Horas en America/Bogota.</small>
            <button onClick={() => window.print()}>
              <Printer size={17} />
              Imprimir / guardar como PDF
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
