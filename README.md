# Autos Colombia — Iteración 3: gestión de pagos
Proyecto React + Express + MongoDB. Fuente base: KamiloVelasquez/Autos_Colombia_v2, commit 67fe742dc2eb4311eadd071ddbff85151dea0519 (18/11/2026).

## Incluye
- Clientes, vehículos, entradas y salidas (I1); usuarios, roles y celdas (I2).
- Mensualidades, pago de saldo completo, consulta, cobro por horas y anulación administrativa (I3).
- Comprobante mensual desde Pagos, con estado y motivo después de anular; impresión del navegador. No es factura electrónica.
- Pruebas de dominio e integración; documentación en docs/iteracion3.

## Instalar y ejecutar
Node.js 22+ y MongoDB Atlas o replica set local. No se usa MySQL.
1. `npm ci --prefix server`
2. `npm ci --prefix client`
3. Para una instalación nueva, copia server/.env.example a server/.env y configura MongoDB. Si ya existe tu .env, consérvalo; no lo reemplaces ni publiques.
4. Solo para preparar una base nueva: `npm run init` (pide contraseña inicial en terminal).
5. `npm run build`
6. `npm start` y abre http://localhost:3001.
La actualización no requiere borrar ni reinicializar datos. Conserva tu .env y respalda tu instalación antes de reemplazar archivos.

## Pruebas
`npm test`: 8 pruebas puras sin conexión a MongoDB.
`npm run test:integration`: requiere MONGODB_URI y MONGODB_DB definidos; la base debe ser nueva y vacía con nombre autos_test_... . Nunca uses la base operativa.
El script guarda resultados en docs/iteracion3/resultados-integracion.json. MONGO_TEST_MEMORY_MODULE permite usar una instalación existente de mongodb-memory-server para un replica set temporal. U3_BROWSER_MODULE permite usar Playwright instalado y CHROME_PATH un Chrome disponible; no son dependencias de producción.
La integración crea datos ficticios y NO elimina bases persistentes. Los resultados adjuntos corresponden al entorno local de revisión, no al PC del estudiante ni a Atlas.

## Documentación y límites
- docs/iteracion3/Informe_Iteracion3.pdf e informe.html: portada, introducción, ocho entregables y conclusiones.
- docs/iteracion3/uml: tres figuras y modelo semántico editable .mdj. Apertura y exportación final en StarUML pendientes; ver LEEME.md.
- docs/iteracion3/mockups.html: seis pantallas documentales con datos ficticios.
- plan-pruebas.csv, trazabilidad.csv y resultados-integracion.json: plan y evidencia de ejecución separados.
- La API devuelve como máximo 500 pagos; no se ha medido rendimiento de grandes volúmenes.
- No hay pasarela de pagos ni abonos parciales. Se registran recaudos recibidos externamente.
- La sesión usa memoria del proceso: reiniciar requiere autenticarse de nuevo. Configuración de desarrollo, no despliegue de producción certificado.
- Esta entrega local no implica publicación en GitHub. Ver CAMBIOS_Y_ENTREGA.md.
