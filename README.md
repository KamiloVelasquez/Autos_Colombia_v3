# Autos Colombia - Iteración 3

Sistema web para la gestión de un parqueadero. Permite administrar clientes, vehículos, celdas, usuarios, entradas, salidas, mensualidades y pagos.

Esta versión conserva las funciones de la Iteración 2 con MongoDB y añade el registro de pagos mensuales completos, consulta de pagos, comprobantes de mensualidad y anulación administrativa.

> Los pagos representan recaudos recibidos por otros medios externos. La aplicación no procesa cargos bancarios, abonos parciales ni pagos electrónicos.

## Contenido

- [Funcionalidades](#funcionalidades)
- [Tecnologías](#tecnologías)
- [Arquitectura](#arquitectura)
- [Modelo de datos](#modelo-de-datos)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Requisitos](#requisitos)
- [Instalación y ejecución](#instalación-y-ejecución)
- [Inicio de sesión](#inicio-de-sesión)
- [Modo desarrollo](#modo-desarrollo)
- [Pruebas](#pruebas)
- [Documentación](#documentación)
- [Solución de problemas](#solución-de-problemas)
- [Alcance y limitaciones](#alcance-y-limitaciones)

## Funcionalidades

### Operación del parqueadero

- Registrar clientes y vehículos.
- Asociar vehículos a tipos y tarifas.
- Consultar disponibilidad de celdas.
- Registrar entradas por horas o mensualidad.
- Registrar salidas y liberar celdas.
- Calcular cobros por hora iniciada.
- Conservar la tarifa aplicada al ingreso y los importes históricos.
- Consultar el historial de movimientos.
- Generar comprobantes imprimibles.

### Mensualidades y pagos

- Crear mensualidades por vehículo y periodo.
- Consultar el valor, lo pagado y el saldo de cada mensualidad.
- Registrar el pago completo de una mensualidad pendiente.
- Seleccionar el medio de pago y una referencia opcional.
- Consultar el estado de los pagos.
- Generar el comprobante mensual desde la página Pagos.
- Incluir estado, datos del operador, fecha y motivo de anulación en el comprobante.
- Permitir a un administrador anular pagos registrados.
- Restaurar el saldo correspondiente al anular un pago mensual.

Los comprobantes mensuales son comprobantes internos. No tienen validez como factura electrónica.

### Usuarios y permisos

- Iniciar y cerrar sesión.
- Crear cuentas con rol `ADMINISTRADOR` u `OPERADOR`.
- Consultar, buscar, editar, activar o desactivar cuentas.
- Cambiar contraseñas propias o de otros usuarios desde la administración.
- Restringir las funciones administrativas desde el servidor.
- Revocar sesiones anteriores al modificar una cuenta.

### Celdas

- Crear celdas con código único.
- Asociar cada celda a un tipo de vehículo.
- Consultar estados disponible, ocupada e inactiva.
- Editar únicamente celdas libres.
- Activar o desactivar celdas sin movimientos vigentes.

## Tecnologías

| Capa | Tecnologías |
| --- | --- |
| Interfaz | React 19, Vite 7, CSS y Lucide React |
| Servidor | Node.js, Express 5 y módulos ES |
| Persistencia | MongoDB y controlador oficial para Node.js |
| Autenticación | express-session y bcryptjs |
| Protección HTTP | Helmet y express-rate-limit |
| Configuración | Variables de entorno y dotenv |
| Pruebas | Node.js Test Runner, integración MongoDB y navegador opcional |

## Arquitectura

La aplicación usa una arquitectura cliente-servidor. Express sirve la interfaz compilada de React y expone la API bajo `/api`.

```mermaid
flowchart LR
    Usuario[Administrador u operador] --> UI[Interfaz React]
    UI -->|HTTP /api y cookie de sesión| API[Express]
    API --> AUTH[Sesiones y permisos]
    API --> DOMAIN[Validaciones y reglas]
    API --> DB[Operaciones y transacciones]
    DB --> MONGO[(MongoDB replica set / Atlas)]
```

### Responsabilidades

- `client/src/main.jsx`: navegación, formularios, tablas y comunicación con la API.
- `client/src/style.css`: estilos y presentación responsive.
- `server/index.js`: rutas HTTP, autenticación, permisos y operaciones.
- `server/domain.js`: validaciones y cálculos del dominio.
- `server/db.js`: conexión, colecciones, índices y transacciones.
- `server/init.js`: preparación inicial y creación de la cuenta administradora.

## Modelo de datos

| Colección | Contenido |
| --- | --- |
| `users` | Cuentas, roles, estado y hash de contraseña |
| `clients` | Datos de clientes |
| `vehicle_types` | Tipos de vehículo y tarifas |
| `vehicles` | Vehículos y referencias a cliente y tipo |
| `spaces` | Celdas, tipo admitido y estado |
| `memberships` | Mensualidades por vehículo y periodo |
| `payments` | Pagos mensuales, estado y motivo de anulación |
| `movements` | Entradas, salidas y cobros por horas |
| `_locks` | Coordinación interna de operaciones |

Los importes se almacenan como pesos colombianos enteros. Las fechas se mantienen en UTC y se presentan en la zona `America/Bogota`.

La ocupación se obtiene de los movimientos vigentes. Las transacciones y los índices únicos protegen pagos, mensualidades y asignaciones.

## Estructura del proyecto

```text
Autos_Colombia_v3/
├── client/
│   ├── src/
│   │   ├── main.jsx
│   │   └── style.css
│   ├── dist/
│   ├── package.json
│   └── vite.config.js
├── server/
│   ├── index.js
│   ├── db.js
│   ├── domain.js
│   ├── init.js
│   ├── .env.example
│   └── package.json
├── tests/
│   ├── domain.test.js
│   └── mongo-integration.mjs
├── docs/
│   └── iteracion3/
├── package.json
├── CAMBIOS_Y_ENTREGA.md
└── README.md
```

## Requisitos

- Node.js 22 o superior.
- npm.
- MongoDB Atlas o MongoDB local configurado como replica set.
- Navegador actualizado.
- Conectividad con el servidor MongoDB.

MongoDB standalone no admite las transacciones utilizadas por la aplicación. No se necesita MySQL.

## Instalación y ejecución

Ejecuta los siguientes comandos desde la carpeta raíz del proyecto.

### 1. Instalar dependencias

```bash
npm ci --prefix server
npm ci --prefix client
```

### 2. Configurar MongoDB

Para una instalación nueva, copia el archivo de ejemplo:

**Windows - PowerShell**

```powershell
Copy-Item server/.env.example server/.env
```

**Linux / macOS**

```bash
cp server/.env.example server/.env
```

Si ya existe `server/.env`, conserva el archivo actual y no lo reemplaces.

Edita `server/.env`:

```dotenv
MONGODB_URI=mongodb+srv://USUARIO:CONTRASENA@HOST_DEL_CLUSTER/?retryWrites=true&w=majority
MONGODB_DB=autos_colombia_v2
PORT=3001
```

Para MongoDB local, utiliza una URI que apunte a un replica set.

No publiques el archivo `.env`, contraseñas o URI con credenciales. El archivo está excluido por `.gitignore`.

### 3. Inicializar una base nueva

Ejecuta únicamente para una instalación nueva:

```bash
npm run init
```

El inicializador:

- Crea las colecciones e índices necesarios.
- Crea las tarifas y celdas iniciales.
- Crea la cuenta `admin` si aún no existen usuarios.
- Solicita una contraseña inicial de entre 12 y 72 bytes UTF-8.

La contraseña se guarda como hash bcrypt y no se imprime.

No ejecutes este comando para actualizar una instalación existente. Conserva la base y el archivo `.env`.

### 4. Compilar y iniciar

```bash
npm run build
npm start
```

Abre http://localhost:3001.

Para detener el servidor usa `Ctrl+C`. Después se puede iniciar nuevamente con `npm start`.

## Inicio de sesión

En una instalación nueva, ingresa con el usuario `admin` y la contraseña definida mediante `npm run init`.

Si existe una cuenta operativa y se olvidó su contraseña:

- Otra cuenta administradora puede restablecerla desde **Usuarios → Cambiar contraseña**.
- La cuenta actual no puede modificar sus propios datos desde la administración de usuarios.
- La recuperación no genera contraseñas temporales ni las envía por correo.

No se recomienda publicar ni compartir en el README las contraseñas locales de prueba o producción.

## Modo desarrollo

Terminal 1 - servidor:

```bash
npm run dev --prefix server
```

Terminal 2 - interfaz:

```bash
npm run dev --prefix client
```

Vite normalmente funciona en http://127.0.0.1:5173 y envía `/api` al servidor de puerto 3001.

Después de cambiar `client/src`, ejecuta `npm run build` para actualizar `client/dist`.

## Pruebas

### Pruebas de dominio

```bash
npm test
```

Ejecuta ocho pruebas sin conexión a MongoDB.

### Prueba de integración

Requiere una base nueva y vacía cuyo nombre empiece por `autos_test_`.

**PowerShell**

```powershell
$baseAnterior = $env:MONGODB_DB
try {
    $env:MONGODB_DB = 'autos_test_' + (Get-Date -Format 'yyyyMMddHHmmss')
    node --env-file=server/.env tests/mongo-integration.mjs
} finally {
    if ($null -eq $baseAnterior) {
        Remove-Item Env:MONGODB_DB -ErrorAction SilentlyContinue
    } else {
        $env:MONGODB_DB = $baseAnterior
    }
}
```

**Linux / macOS**

```bash
MONGODB_DB="autos_test_$(date +%Y%m%d%H%M%S)" node --env-file=server/.env tests/mongo-integration.mjs
```

El script crea datos ficticios y no elimina bases persistentes. Nunca lo ejecutes sobre la base operativa.

Si ya exportaste `MONGODB_URI` y `MONGODB_DB` en la terminal:

```bash
npm run test:integration
```

Las herramientas opcionales permiten verificar con Playwright y MongoDB temporal:

- `U3_BROWSER_MODULE`: módulo Playwright disponible.
- `CHROME_PATH`: ejecutable de Chrome.
- `MONGO_TEST_MEMORY_MODULE`: módulo mongodb-memory-server.

La verificación registrada en esta entrega obtuvo 8/8 pruebas de dominio y 40/40 comprobaciones de integración aprobadas sobre MongoDB replica set temporal.

## Documentación

La carpeta `docs/iteracion3` contiene:

- `Informe_Iteracion3.pdf` e `informe.html`.
- `mockups.html` con seis pantallas documentales.
- `plan-pruebas.csv` y `trazabilidad.csv`.
- `resultados-integracion.json`.
- `VERIFICACION.md`.
- `uml/Autos_Colombia_Iteracion3.mdj`.
- Tres diagramas UML en PNG y SVG.
- Evidencias visuales y PDF de comprobantes.

La carpeta `uml/LEEME.md` explica la revisión de los diagramas. El archivo `.mdj` requiere validación y exportación final en StarUML.

## Solución de problemas

| Problema | Qué revisar |
| --- | --- |
| Falta `MONGODB_URI` | Crear `server/.env` y definir la URI |
| Error de autenticación | Usuario, contraseña, permisos y caracteres codificados de la URI |
| No conecta a Atlas | IP autorizada, red disponible y clúster correcto |
| Error de transacciones | Usar Atlas o replica set, no MongoDB standalone |
| Usuario o contraseña incorrectos | Usuario escrito como `admin`, mayúsculas según corresponda y contraseña guardada |
| No aparece Usuarios | Iniciar sesión con rol `ADMINISTRADOR` |
| No permite cambiar una cuenta propia | Usar otra cuenta administradora |
| No aparece la interfaz | Ejecutar `npm run build` y comprobar `client/dist` |
| Vite abre, pero falla la API | Encender el servidor y confirmar el puerto del proxy |
| La sesión desaparece | Las sesiones se almacenan en memoria del proceso |

## Alcance y limitaciones

- Proyecto académico orientado a ejecución local o entorno controlado.
- Las sesiones tienen una duración máxima absoluta de 30 minutos.
- Reiniciar el servidor reinicia las sesiones en memoria.
- No hay pasarela de pagos ni abonos parciales.
- Los comprobantes no son facturas electrónicas.
- La API devuelve como máximo 500 pagos.
- No se ha certificado rendimiento para grandes volúmenes.
- No se incluye migración automática desde MySQL.
- Para una publicación pública se requiere HTTPS, persistencia de sesiones y una configuración de producción.

Antes de publicar, verifica que no haya credenciales, bases reales, archivos `.env` ni carpetas `node_modules`. Conserva los archivos `package-lock.json` para instalaciones reproducibles.
