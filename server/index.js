import express from "express";
import session from "express-session";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { col, client, db, id, dto, transaction } from "./db.js";
import {
  requireValue,
  plate,
  bogotaDate,
  period,
  expiryWarning,
  positiveInteger,
  text,
  hourlyCharge,
} from "./domain.js";
export const app = express();
const port = Number(process.env.PORT || 3001);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "script-src": ["'self'"],
        "img-src": ["'self'", "data:"],
        "style-src": ["'self'", "'unsafe-inline'"],
      },
    },
  }),
);
app.use(express.json({ limit: "32kb" }));
app.use(
  session({
    secret: randomBytes(48).toString("hex"),
    resave: false,
    saveUninitialized: false,
    rolling: false,
    cookie: {
      httpOnly: true,
      sameSite: "strict",
      secure: false,
      maxAge: 1800000,
    },
  }),
);
const allowedOrigins = new Set([
  "https://autos-colombia-v2bd.vercel.app",
  "https://autos-colombia-v2.vercel.app",
  `http://localhost:${port}`,
  `http://127.0.0.1:${port}`,
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

app.use("/api", (req, res, next) => {
  const origin = req.get("origin");

  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    origin &&
    !allowedOrigins.has(origin)
  ) {
    return res.status(403).json({ error: "Origen no permitido." });
  }

  next();
});

const route = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
const one = async (n, v, s) => {
  const r = await col(n).findOne({ _id: id(v) }, { session: s });
  requireValue(r, "Registro no encontrado.", 404);
  return dto(r);
};
const list = async (n, q = {}, s) =>
  (await col(n).find(q, { session: s }).toArray()).map(dto);
const now = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const bool = (v) => {
  requireValue([true, false, 0, 1, "0", "1"].includes(v), "Estado inválido.");
  return v === true || v === 1 || v === "1";
};
function password(p) {
  requireValue(
    typeof p === "string" &&
      p.length >= 12 &&
      Buffer.byteLength(p, "utf8") <= 72,
    "Contraseña: mínimo 12 caracteres y máximo 72 bytes UTF-8.",
  );
  return p;
}
function role(v) {
  requireValue(["ADMINISTRADOR", "OPERADOR"].includes(v), "Rol inválido.");
  return v;
}
const username = (v) => text(v, "Usuario", 60).toLowerCase();
async function insert(n, body, s) {
  const r = await col(n).insertOne(body, { session: s });
  return { id: String(r.insertedId) };
}
app.get(
  "/api/health",
  route(async (req, res) => {
    await db.command({ ping: 1 });
    res.json({ ok: true, database: "mongodb" });
  }),
);
app.post(
  "/api/login",
  rateLimit({ windowMs: 900000, limit: 30 }),
  route(async (req, res) => {
    const u = await col("users").findOne({
      username: String(req.body.username || "")
        .trim()
        .toLowerCase(),
      active: true,
    });
    requireValue(
      u &&
        (await bcrypt.compare(
          String(req.body.password || ""),
          u.password_hash,
        )),
      "Usuario o contraseña incorrectos.",
      401,
    );
    req.session.regenerate((e) => {
      if (e)
        return res.status(500).json({ error: "No se pudo iniciar sesión." });
      req.session.userId = String(u._id);
      req.session.version = u.session_version;
      req.session.started = Date.now();
      res.json({ id: String(u._id), name: u.name, role: u.role });
    });
  }),
);
app.post("/api/logout", (req, res) =>
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.json({ ok: true });
  }),
);
app.use(
  "/api",
  route(async (req, res, next) => {
    requireValue(
      req.session.userId && Date.now() - req.session.started < 1800000,
      "Inicia sesión para continuar.",
      401,
    );
    const u = await col("users").findOne({
      _id: id(req.session.userId),
      active: true,
    });
    requireValue(
      u && u.session_version === req.session.version,
      "Sesión vencida o cuenta desactivada.",
      401,
    );
    req.user = { id: String(u._id), name: u.name, role: u.role };
    next();
  }),
);
const admin = (req, res, next) =>
  req.user.role === "ADMINISTRADOR"
    ? next()
    : res
        .status(403)
        .json({ error: "Esta función requiere un administrador." });
// Recheck inside each serialized write: a concurrent revocation cannot bypass permissions.
async function mutate(req, fn, adminOnly = false) {
  return transaction(async (s) => {
    const u = await one("users", req.user.id, s);
    requireValue(
      u.active && u.session_version === req.session.version,
      "Sesión revocada.",
      401,
    );
    if (adminOnly)
      requireValue(
        u.role === "ADMINISTRADOR",
        "Se requiere administrador.",
        403,
      );
    return fn(s);
  });
}
app.get("/api/me", (req, res) => res.json(req.user));
app.put(
  "/api/me/password",
  route(async (req, res) => {
    const b = req.body;
    const nextPassword = password(b.new_password);
    requireValue(
      typeof b.confirm_password === "string" &&
        b.confirm_password === nextPassword,
      "La confirmación de la contraseña no coincide.",
    );

    await mutate(req, async (s) => {
      const u = await one("users", req.user.id, s);
      requireValue(
        typeof b.current_password === "string" &&
          (await bcrypt.compare(b.current_password, u.password_hash)),
        "La contraseña actual es incorrecta.",
        401,
      );
      requireValue(
        !(await bcrypt.compare(nextPassword, u.password_hash)),
        "La nueva contraseña debe ser diferente a la actual.",
      );

      const hash = await bcrypt.hash(nextPassword, 12);
      const nextVersion = u.session_version + 1;
      await col("users").updateOne(
        { _id: id(u.id) },
        { $set: { password_hash: hash }, $inc: { session_version: 1 } },
        { session: s },
      );
      req.session.version = nextVersion;
    });

    res.json({ ok: true });
  }),
);
app.get(
  "/api/users",
  admin,
  route(async (req, res) =>
    res.json(
      (await list("users")).map(
        ({ password_hash, session_version, ...u }) => u,
      ),
    ),
  ),
);
app.post(
  "/api/users",
  admin,
  route(async (req, res) => {
    const b = req.body;
    const hash = await bcrypt.hash(password(b.password), 12);
    res.status(201).json(
      await mutate(
        req,
        (s) =>
          insert(
            "users",
            {
              name: text(b.name, "Nombre"),
              username: username(b.username),
              role: role(b.role),
              active: true,
              session_version: 1,
              password_hash: hash,
            },
            s,
          ),
        true,
      ),
    );
  }),
);
app.put(
  "/api/users/:id",
  admin,
  route(async (req, res) => {
    const b = req.body;
    const hash =
      b.password !== undefined
        ? await bcrypt.hash(password(b.password), 12)
        : null;
    await mutate(
      req,
      async (s) => {
        const u = await one("users", req.params.id, s);
        requireValue(
          u.id !== req.user.id,
          "Modifica tu cuenta mediante otro administrador.",
        );
        const change = {};
        if (b.name !== undefined) change.name = text(b.name, "Nombre");
        if (b.username !== undefined) change.username = username(b.username);
        if (b.role !== undefined) change.role = role(b.role);
        if (b.active !== undefined) change.active = bool(b.active);
        if (hash) change.password_hash = hash;
        requireValue(Object.keys(change).length, "No hay cambios.");
        await col("users").updateOne(
          { _id: id(u.id) },
          { $set: change, $inc: { session_version: 1 } },
          { session: s },
        );
      },
      true,
    );
    res.json({ ok: true });
  }),
);
app.get(
  "/api/types",
  route(async (req, res) => res.json(await list("vehicle_types"))),
);
app.post(
  "/api/types",
  admin,
  route(async (req, res) =>
    res.status(201).json(
      await mutate(
        req,
        (s) =>
          insert(
            "vehicle_types",
            {
              name: text(req.body.name, "Nombre", 50),
              monthly_rate: positiveInteger(req.body.monthly_rate),
              hourly_rate: positiveInteger(req.body.hourly_rate),
            },
            s,
          ),
        true,
      ),
    ),
  ),
);
app.put(
  "/api/types/:id",
  admin,
  route(async (req, res) => {
    await mutate(
      req,
      async (s) => {
        await one("vehicle_types", req.params.id, s);
        await col("vehicle_types").updateOne(
          { _id: id(req.params.id) },
          {
            $set: {
              monthly_rate: positiveInteger(req.body.monthly_rate),
              hourly_rate: positiveInteger(req.body.hourly_rate),
            },
          },
          { session: s },
        );
      },
      true,
    );
    res.json({ ok: true });
  }),
);
app.get(
  "/api/clients",
  route(async (req, res) => res.json(await list("clients"))),
);
app.post(
  "/api/clients",
  admin,
  route(async (req, res) =>
    res.status(201).json(
      await mutate(
        req,
        (s) =>
          insert(
            "clients",
            {
              name: text(req.body.name, "Nombre"),
              document: text(req.body.document, "Documento", 30),
              phone: text(req.body.phone, "Teléfono", 30),
              active: true,
            },
            s,
          ),
        true,
      ),
    ),
  ),
);
app.put(
  "/api/clients/:id",
  admin,
  route(async (req, res) => {
    await mutate(
      req,
      async (s) => {
        await one("clients", req.params.id, s);
        await col("clients").updateOne(
          { _id: id(req.params.id) },
          {
            $set: {
              name: text(req.body.name, "Nombre"),
              phone: text(req.body.phone, "Teléfono", 30),
              active: req.body.active === "" ? false : bool(req.body.active),
            },
          },
          { session: s },
        );
      },
      true,
    );
    res.json({ ok: true });
  }),
);
async function vehicle(v, s) {
  const t = await one("vehicle_types", v.type_id, s),
    c = v.client_id ? await one("clients", v.client_id, s) : null;
  return {
    ...v,
    client_name: c?.name || null,
    client_active: c?.active,
    type_name: t.name,
    monthly_rate: t.monthly_rate,
    hourly_rate: t.hourly_rate,
  };
}
app.get(
  "/api/vehicles",
  route(async (req, res) =>
    res.json(
      await Promise.all((await list("vehicles")).map((v) => vehicle(v))),
    ),
  ),
);
app.post(
  "/api/vehicles",
  admin,
  route(async (req, res) =>
    res.status(201).json(
      await mutate(
        req,
        async (s) => {
          await one("clients", req.body.client_id, s);
          await one("vehicle_types", req.body.type_id, s);
          return insert(
            "vehicles",
            {
              plate: plate(req.body.plate),
              client_id: req.body.client_id,
              type_id: req.body.type_id,
              active: true,
            },
            s,
          );
        },
        true,
      ),
    ),
  ),
);
app.post(
  "/api/visitors",
  route(async (req, res) =>
    res.status(201).json(
      await mutate(req, async (s) => {
        await one("vehicle_types", req.body.type_id, s);
        return insert(
          "vehicles",
          {
            plate: plate(req.body.plate),
            client_id: null,
            type_id: req.body.type_id,
            active: true,
          },
          s,
        );
      }),
    ),
  ),
);
app.put(
  "/api/vehicles/:id",
  admin,
  route(async (req, res) => {
    await mutate(
      req,
      async (s) => {
        const v = await one("vehicles", req.params.id, s);
        requireValue(
          !(await col("movements").findOne(
            { vehicle_id: v.id, status: "EN_CURSO" },
            { session: s },
          )),
          "No se puede modificar un vehículo que está dentro.",
        );
        await one("clients", req.body.client_id, s);
        await col("vehicles").updateOne(
          { _id: id(v.id) },
          {
            $set: {
              client_id: req.body.client_id,
              active: req.body.active === "" ? false : bool(req.body.active),
            },
          },
          { session: s },
        );
      },
      true,
    );
    res.json({ ok: true });
  }),
);
async function spaces(s) {
  return Promise.all(
    (await list("spaces", {}, s)).map(async (x) => {
      const m = await col("movements").findOne(
        { space_id: x.id, status: "EN_CURSO" },
        { session: s },
      );
      const t = await one("vehicle_types", x.type_id, s);
      return {
        ...x,
        type_name: t.name,
        movement_id: m ? String(m._id) : null,
        plate: m ? (await one("vehicles", m.vehicle_id, s)).plate : null,
        state: !x.active ? "INACTIVA" : m ? "OCUPADA" : "DISPONIBLE",
      };
    }),
  );
}
app.get(
  "/api/spaces",
  route(async (req, res) =>
    res.json((await spaces()).sort((a, b) => a.code.localeCompare(b.code))),
  ),
);
app.post(
  "/api/spaces",
  admin,
  route(async (req, res) =>
    res.status(201).json(
      await mutate(
        req,
        async (s) => {
          await one("vehicle_types", req.body.type_id, s);
          return insert(
            "spaces",
            {
              code: text(req.body.code, "Código", 15).toUpperCase(),
              type_id: req.body.type_id,
              active: true,
            },
            s,
          );
        },
        true,
      ),
    ),
  ),
);
app.put(
  "/api/spaces/:id",
  admin,
  route(async (req, res) => {
    await mutate(
      req,
      async (s) => {
        const x = await one("spaces", req.params.id, s);
        requireValue(
          !(await col("movements").findOne(
            { space_id: x.id, status: "EN_CURSO" },
            { session: s },
          )),
          "La celda está ocupada.",
          409,
        );
        const change = {};
        if (req.body.code !== undefined)
          change.code = text(req.body.code, "Código", 15).toUpperCase();
        if (req.body.type_id !== undefined) {
          await one("vehicle_types", req.body.type_id, s);
          change.type_id = req.body.type_id;
        }
        if (req.body.active !== undefined)
          change.active = bool(req.body.active);
        requireValue(Object.keys(change).length, "No hay cambios.");
        await col("spaces").updateOne(
          { _id: id(x.id) },
          { $set: change },
          { session: s },
        );
      },
      true,
    );
    res.json({ ok: true });
  }),
);
async function paid(mid, s) {
  return (
    await list("payments", { membership_id: mid, status: "REGISTRADO" }, s)
  ).reduce((sum, p) => sum + p.amount, 0);
}
async function validateEntry(p, mode, s) {
  requireValue(["HORA", "MENSUALIDAD"].includes(mode), "Modalidad inválida.");
  const raw = await col("vehicles").findOne(
    { plate: plate(p) },
    { session: s },
  );
  requireValue(raw, "Placa no registrada.", 404);
  const v = await vehicle(dto(raw), s);
  requireValue(
    v.active && (!v.client_id || v.client_active),
    "Vehículo o cliente inactivo.",
  );
  requireValue(
    !(await col("movements").findOne(
      { vehicle_id: v.id, status: "EN_CURSO" },
      { session: s },
    )),
    "El vehículo ya se encuentra dentro.",
    409,
  );
  if (mode === "MENSUALIDAD") {
    requireValue(v.client_id && v.client_active, "Se requiere cliente activo.");
    const per = bogotaDate().slice(0, 7);
    const ms = await col("memberships").findOne(
      { vehicle_id: v.id, period: per },
      { session: s },
    );
    requireValue(
      ms && (await paid(String(ms._id), s)) >= ms.amount,
      "Mensualidad del mes actual pendiente.",
    );
    return { ...v, billing_mode: mode, period: per, ...expiryWarning(per) };
  }
  return { ...v, billing_mode: mode };
}
app.get(
  "/api/entry-check/:plate",
  route(async (req, res) => {
    const v = await validateEntry(req.params.plate, req.query.mode);
    res.json({
      vehicle: v,
      spaces: (await spaces()).filter(
        (x) => x.type_id === v.type_id && x.state === "DISPONIBLE",
      ),
    });
  }),
);
app.post(
  "/api/entries",
  route(async (req, res) =>
    res.status(201).json(
      await mutate(req, async (s) => {
        const v = await validateEntry(req.body.plate, req.body.mode, s),
          x = await one("spaces", req.body.space_id, s);
        requireValue(
          x.active && x.type_id === v.type_id,
          "Celda inactiva o incompatible.",
        );
        requireValue(
          !(await col("movements").findOne(
            { space_id: x.id, status: "EN_CURSO" },
            { session: s },
          )),
          "Celda ocupada.",
          409,
        );
        return insert(
          "movements",
          {
            vehicle_id: v.id,
            space_id: x.id,
            entry_by: req.user.id,
            entry_at: now(),
            status: "EN_CURSO",
            billing_mode: v.billing_mode,
            hourly_rate: v.billing_mode === "HORA" ? v.hourly_rate : null,
            exit_at: null,
          },
          s,
        );
      }),
    ),
  ),
);
async function activeMovement(p, s) {
  const v = await col("vehicles").findOne({ plate: plate(p) }, { session: s });
  requireValue(v, "Placa no registrada.", 404);
  const m = await col("movements").findOne(
    { vehicle_id: String(v._id), status: "EN_CURSO" },
    { session: s },
  );
  requireValue(m, "No hay entrada en curso.", 409);
  return dto(m);
}
const charge = (m, time) =>
  m.billing_mode === "HORA"
    ? hourlyCharge(
        m.entry_at.replace(" ", "T") + "Z",
        time.replace(" ", "T") + "Z",
        m.hourly_rate,
      )
    : { hours: 0, amount: 0 };
function paymentFields(b) {
  requireValue(
    ["EFECTIVO", "TRANSFERENCIA", "TARJETA"].includes(b.method),
    "Medio de pago inválido.",
  );
  return {
    method: b.method,
    reference: b.method === "EFECTIVO" ? null : text(b.reference, "Referencia"),
  };
}
app.get(
  "/api/exit-check/:plate",
  route(async (req, res) => {
    const m = await activeMovement(req.params.plate);
    res.json({ ...m, ...charge(m, now()) });
  }),
);
app.post(
  "/api/exits",
  route(async (req, res) =>
    res.json(
      await mutate(req, async (s) => {
        const m = await activeMovement(req.body.plate, s),
          time = now(),
          c = charge(m, time);
        let p = { method: null, reference: null };
        if (m.billing_mode === "HORA") {
          requireValue(
            Number(req.body.expected_amount) === c.amount,
            "El valor cambió. Consulta la salida nuevamente.",
            409,
          );
          p = paymentFields(req.body);
        }
        await col("movements").updateOne(
          { _id: id(m.id) },
          {
            $set: {
              status: "FINALIZADO",
              exit_at: time,
              exit_by: req.user.id,
              hours_charged: c.hours,
              amount: c.amount,
              payment_method: p.method,
              payment_reference: p.reference,
            },
          },
          { session: s },
        );
        return { id: m.id };
      }),
    ),
  ),
);
async function movement(m) {
  const v = await vehicle(await one("vehicles", m.vehicle_id)),
    s = await one("spaces", m.space_id),
    u = await one("users", m.entry_by),
    x = m.exit_by ? await one("users", m.exit_by) : null;
  return {
    ...m,
    plate: v.plate,
    type_name: v.type_name,
    client_name: v.client_name,
    space_code: s.code,
    entry_operator: u.name,
    exit_operator: x?.name || null,
    minutes: Math.floor(
      (Date.parse((m.exit_at || now()).replace(" ", "T") + "Z") -
        Date.parse(m.entry_at.replace(" ", "T") + "Z")) /
        60000,
    ),
  };
}
app.get(
  "/api/movements",
  route(async (req, res) => {
    let rows = await list("movements");
    const q = req.query;
    if (q.status) rows = rows.filter((m) => m.status === q.status);
    if (q.space_id) rows = rows.filter((m) => m.space_id === q.space_id);
    for (const k of ["from", "to"])
      if (q[k])
        requireValue(/^\d{4}-\d{2}-\d{2}$/.test(q[k]), "Fecha inválida.");
    if (q.from || q.to)
      rows = rows.filter((m) => {
        const d = bogotaDate(new Date(m.entry_at.replace(" ", "T") + "Z"));
        return (!q.from || d >= q.from) && (!q.to || d <= q.to);
      });
    if (q.plate) {
      const vs = await list("vehicles");
      const ids = new Set(
        vs
          .filter((v) => v.plate.includes(String(q.plate).toUpperCase()))
          .map((v) => v.id),
      );
      rows = rows.filter((m) => ids.has(m.vehicle_id));
    }
    rows.sort(
      (a, b) =>
        b.entry_at.localeCompare(a.entry_at) || b.id.localeCompare(a.id),
    );
    const page = Math.max(1, parseInt(q.page) || 1);
    res.json({
      total: rows.length,
      page,
      rows: await Promise.all(
        rows.slice((page - 1) * 50, page * 50).map(movement),
      ),
    });
  }),
);
app.get(
  "/api/movements/:id",
  route(async (req, res) =>
    res.json(await movement(await one("movements", req.params.id))),
  ),
);
app.post(
  "/api/movements/:id/void",
  admin,
  route(async (req, res) => {
    await mutate(
      req,
      async (s) => {
        const m = await one("movements", req.params.id, s);
        requireValue(m.status !== "ANULADO", "Ya anulado.", 409);
        await col("movements").updateOne(
          { _id: id(m.id) },
          {
            $set: {
              status: "ANULADO",
              void_reason: text(req.body.reason, "Motivo", 500),
              void_by: req.user.id,
              void_at: now(),
            },
          },
          { session: s },
        );
      },
      true,
    );
    res.json({ ok: true });
  }),
);
app.get(
  "/api/memberships",
  route(async (req, res) =>
    res.json(
      await Promise.all(
        (await list("memberships")).map(async (m) => {
          const v = await vehicle(await one("vehicles", m.vehicle_id));
          return {
            ...m,
            plate: v.plate,
            client_name: v.client_name,
            paid: await paid(m.id),
          };
        }),
      ),
    ),
  ),
);
app.post(
  "/api/memberships",
  route(async (req, res) =>
    res.status(201).json(
      await mutate(req, async (s) => {
        const v = await vehicle(
          await one("vehicles", req.body.vehicle_id, s),
          s,
        );
        requireValue(
          v.active && v.client_id && v.client_active,
          "Se requiere vehículo y cliente activos.",
        );
        return insert(
          "memberships",
          {
            vehicle_id: v.id,
            period: period(req.body.period),
            amount: v.monthly_rate,
            created_by: req.user.id,
            created_at: now(),
          },
          s,
        );
      }),
    ),
  ),
);
app.post(
  "/api/payments",
  route(async (req, res) =>
    res.status(201).json(
      await mutate(req, async (s) => {
        const m = await one("memberships", req.body.membership_id, s),
          amount = m.amount - (await paid(m.id, s));
        requireValue(amount > 0, "Mensualidad ya pagada.", 409);
        return {
          ...(await insert(
            "payments",
            {
              membership_id: m.id,
              amount,
              ...paymentFields(req.body),
              status: "REGISTRADO",
              created_by: req.user.id,
              created_at: now(),
            },
            s,
          )),
          amount,
        };
      }),
    ),
  ),
);
app.get(
  "/api/payments/:id/receipt",
  route(async (req, res) => {
    const p = await one("payments", req.params.id);
    const m = await one("memberships", p.membership_id);
    const v = await vehicle(await one("vehicles", m.vehicle_id));
    const operator = await one("users", p.created_by);
    res.json({
      id: p.id, kind: "MENSUALIDAD", plate: v.plate,
      client_name: v.client_name, period: m.period,
      amount: p.amount, method: p.method, reference: p.reference,
      status: p.status, created_at: p.created_at,
      operator_name: operator.name,
      void_reason: p.void_reason || null, void_at: p.void_at || null,
    });
  }),
);
app.post(
  "/api/payments/:id/void",
  admin,
  route(async (req, res) => {
    await mutate(
      req,
      async (s) => {
        const p = await one("payments", req.params.id, s);
        requireValue(p.status === "REGISTRADO", "Ya anulado.", 409);
        await col("payments").updateOne(
          { _id: id(p.id) },
          {
            $set: {
              status: "ANULADO",
              void_reason: text(req.body.reason, "Motivo", 500),
              void_by: req.user.id,
              void_at: now(),
            },
          },
          { session: s },
        );
      },
      true,
    );
    res.json({ ok: true });
  }),
);
app.get(
  "/api/payments",
  route(async (req, res) => {
    const rows = [];
    for (const p of await list("payments")) {
      const m = await one("memberships", p.membership_id),
        v = await one("vehicles", m.vehicle_id),
        u = await one("users", p.created_by);
      rows.push({
        ...p,
        kind: "MENSUALIDAD",
        plate: v.plate,
        period: m.period,
        operator_name: u.name,
      });
    }
    for (const m of await list("movements", {
      billing_mode: "HORA",
      exit_at: { $ne: null },
    })) {
      const v = await one("vehicles", m.vehicle_id);
      rows.push({
        id: m.id,
        kind: "HORA",
        plate: v.plate,
        period: bogotaDate(new Date(m.exit_at.replace(" ", "T") + "Z")).slice(
          0,
          7,
        ),
        created_at: m.exit_at,
        method: m.payment_method,
        reference: m.payment_reference,
        amount: m.amount,
        status: m.status === "ANULADO" ? "ANULADO" : "REGISTRADO",
      });
    }
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    res.json(rows.slice(0, 500));
  }),
);
app.use("/api", (req, res) =>
  res.status(404).json({ error: "Ruta no encontrada." }),
);
app.use(
  express.static(fileURLToPath(new URL("../client/dist", import.meta.url))),
);
app.use((err, req, res, next) =>
  res.status(err.code === 11000 ? 409 : err.status || 500).json({
    error:
      err.code === 11000
        ? "El registro ya existe."
        : err.status
          ? err.message
          : "No fue posible completar la operación. Comprueba MongoDB y su replica set.",
  }),
);
if (process.env.NODE_ENV !== "test") {
  await client.connect();
  const server = app.listen(port, "127.0.0.1", () =>
    console.log(`Autos Colombia: http://localhost:${port}`),
  );
  process.on("SIGINT", () =>
    server.close(async () => {
      await client.close();
      process.exit(0);
    }),
  );
}

export default app;
