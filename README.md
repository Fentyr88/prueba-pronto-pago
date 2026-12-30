# Pronto pago de facturas

Versión reducida de una plataforma donde un proveedor cobra sus facturas aprobadas antes del vencimiento, usando el cupo que el pagador tiene con un banco. Todos los datos son ficticios.

## Documentos

| Documento | Contenido |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Vistas local y AWS, decisiones, fallas y riesgos |
| [BUSINESS_SUMMARY.md](BUSINESS_SUMMARY.md) | Resumen para negocio |
| [AI_USAGE.md](AI_USAGE.md) | Registro del uso de IA |
| `docs/requests/` | Colección de Postman para ES-01 a ES-12. |
| [Enunciado](.claude/rules/technical-test.md) | Prueba técnica en Markdown |
| [Reglas de negocio](.claude/rules/business-rules.md) | Diseño detallado |

## Versiones

| Componente | Versión |
|---|---|
| Node.js | 22.20.0 (`.nvmrc`) |
| pnpm | 12 |
| NestJS | 11 |
| Prisma | 6.19.3 |
| PostgreSQL | 17 |
| Angular | 21 |
| TypeScript | 5.9 |
| Docker (opcional) | Probado con Docker 29.10 y Compose 5.8 |

## Instalación, configuración y ejecución

Hay dos formas de ejecutar la aplicación. Las dos usan el mismo código y las mismas direcciones:

| Forma | Qué necesita | Para qué conviene |
|---|---|---|
| [Con Docker](#con-docker) | Docker | Probarla con un solo comando |
| [Con pnpm](#con-pnpm) | Node.js, pnpm y PostgreSQL | Desarrollar y ejecutar las pruebas |

En `.env`, escriba entre comillas simples un valor que tenga `$` o `#`: `'mi$clave#1'`. Sin ellas, se puede leer incompleto.

### Con Docker

Requisito: Docker con Compose, por ejemplo Docker Desktop encendido. No hace falta instalar Node.js, pnpm ni PostgreSQL.

1. Copie [.env.example](.env.example) como `.env` en la raíz y complete estas cuatro variables. Si falta una, el comando se detiene y dice cuál:

   | Variable | Contenido |
   |---|---|
   | `POSTGRES_PASSWORD` | Contraseña de la base de Docker, solo con letras y números. Este comando genera una: `docker run --rm node:22.20.0-bookworm-slim node -p "crypto.randomBytes(24).toString('hex')"` |
   | `JWT_SECRET` | Al menos 32 caracteres. Sirve el mismo comando, con otro resultado |
   | `SEED_USER_PASSWORD` | Contraseña que tendrán los tres usuarios de prueba |
   | `BUSINESS_CLOCK_START` | `2026-03-02T10:00:00-05:00` reproduce los ejemplos del enunciado |

   Las variables opcionales de la tabla de pnpm también funcionan, menos `PORT` y `TRUST_PROXY_HOPS`. `DATABASE_URL` y `CORS_ORIGIN` se ignoran: Docker usa las suyas.

2. Inicie todo:

   ```bash
   docker compose up --build
   ```

   Se inicia la base, se aplican las migraciones, se carga el Anexo A y después arrancan la API y el frontend. Abra `http://localhost:4200`. La primera vez tarda varios minutos, porque descarga y construye las imágenes.

| Comando | Qué hace |
|---|---|
| `docker compose up --build -d` | Inicia todo sin ocupar la terminal. Repetirlo no duplica ni borra datos |
| `docker compose logs -f api` | Muestra los logs de la API |
| `docker compose stop` | Detiene todo. La API tiene 30 segundos para terminar lo que está haciendo |
| `docker compose run --rm setup pnpm db:reset` | **Borra los datos de la base de Docker** y carga otra vez el Anexo A. Después hay que ingresar de nuevo |
| `docker compose run --rm setup pnpm payments:list` | Muestra los pagos ejecutados por negociación |
| `docker compose run --rm setup pnpm outbox:redeliver ID` | Entrega otra vez el mensaje de pago de una negociación |
| `docker compose down --volumes` | Elimina los contenedores y **borra la base de Docker** |

Para cambiar `TREASURY_MODE` u otra variable, edite `.env` y ejecute `docker compose up -d`: se recrea solo la API, y el reloj vuelve a `BUSINESS_CLOCK_START`.

Tenga en cuenta:

- Usa los mismos puertos que `pnpm start`, 3000 y 4200: no ejecute los dos a la vez.
- La base de Docker es otra: no toca la de su PostgreSQL, y los datos no se comparten.
- `POSTGRES_PASSWORD` queda fija al crear la base. Para cambiarla, ejecute antes `docker compose down --volumes`.
- `SEED_USER_PASSWORD` se aplica al cargar los usuarios. Para cambiarla, ejecute `db:reset`.

### Con pnpm

Requisitos: Node.js 22.20.0, pnpm 12, PostgreSQL 17 en ejecución y [gitleaks](https://github.com/gitleaks/gitleaks#installing), que se usa antes de cada commit.

1. Copie [.env.example](.env.example) como `.env` en la raíz y complete los valores:

   | Variable | Contenido |
   |---|---|
   | `DATABASE_URL` | `postgresql://USUARIO:CONTRASEÑA@localhost:5432/early_payment?schema=public`. Los caracteres especiales de la contraseña se escriben codificados: `@` es `%40`, `#` es `%23` |
   | `SEED_USER_PASSWORD` | Contraseña que tendrán los tres usuarios de prueba, de 1 a 128 caracteres. La base guarda solo su hash |
   | `BUSINESS_CLOCK_START` | Hora en que arranca el reloj de negocio, con zona horaria: `2026-03-02T10:00:00-05:00` reproduce los ejemplos del enunciado. Con `real` usa la hora actual |
   | `CORS_ORIGIN` | Dirección del frontend: `http://localhost:4200` |
   | `JWT_SECRET` | Secreto que firma los tokens, de al menos 32 caracteres. Este comando genera uno: `node -p "crypto.randomBytes(48).toString('base64url')"` |
   | `PORT` | Opcional. Puerto de la API; si está vacío, 3000 |
   | `DATABASE_CONNECTION_LIMIT` | Opcional. Conexiones de la API a la base; si está vacío, 10 |
   | `DATABASE_POOL_TIMEOUT_SECONDS` | Opcional. Segundos que se espera una conexión libre; si está vacío, 2 |
   | `DATABASE_CONNECT_TIMEOUT_SECONDS` | Opcional. Segundos que se espera al conectar con la base; si está vacío, 3 |
   | `RATE_LIMIT_WRITES_PER_MINUTE` | Opcional. Escrituras por minuto de cada usuario; si está vacío, 300 |
   | `RATE_LIMIT_READS_PER_MINUTE` | Opcional. Consultas por minuto de cada usuario; si está vacío, 600 |
   | `RATE_LIMIT_LOGIN_PER_MINUTE` | Opcional. Intentos de ingreso por minuto desde una IP; si está vacío, 10 |
   | `TRUST_PROXY_HOPS` | Opcional. Balanceadores que hay delante de la API; si está vacío, 0 |
   | `DISBURSEMENT_DELAY_SECONDS` | Opcional. Segundos entre confirmar y pagar, durante los que se puede cancelar, de 0 a 3600; si está vacío, 15 |
   | `DISBURSEMENT_RETRY_SECONDS` | Opcional. Primera espera después de una falla de tesorería, de 0 a 600; se duplica en cada una. Si está vacío, 5 |
   | `TREASURY_MODE` | Opcional. Cómo responde la tesorería simulada: `OK`, `TRANSIENT_ERROR`, `TIMEOUT_AFTER_SUCCESS` o `PERMANENT_REJECTION`; si está vacío, `OK` |
   | `TREASURY_TRANSIENT_FAILURES` | Opcional. Fallas de cada negociación antes de pagar en el modo `TRANSIENT_ERROR`, de 0 a 10; si está vacío, 2 |
   | `TREASURY_TIMEOUT_SECONDS` | Opcional. Segundos que se espera cada respuesta de tesorería, de 1 a 10; si está vacío, 5 |
   | `STUCK_NEGOTIATION_MINUTES` | Opcional. Minutos sin avances para avisar en los logs que un pago está atascado, de 1 a 1440; si está vacío, 5 |
   | `POSTGRES_PASSWORD` | Solo la usa Docker. Déjela vacía |

   Para cargar los datos bastan las dos primeras. La API no arranca si falta una variable obligatoria o si alguna es inválida: el error dice cuál, sin mostrar su valor.

2. Instale las dependencias y cargue los datos. `pnpm db:setup` crea la base `early_payment` si no existe:

   ```bash
   pnpm install
   pnpm db:setup
   ```

   Si su usuario de PostgreSQL no tiene permiso para crear bases, pida a un administrador que cree `early_payment` con ese usuario como dueño, por ejemplo en pgAdmin, y repita `pnpm db:setup`.

3. Compile e inicie la API y el frontend:

   ```bash
   pnpm build
   pnpm start
   ```

   Abra `http://localhost:4200` e ingrese con un [usuario de prueba](#usuarios-de-prueba) y la contraseña de `SEED_USER_PASSWORD`. La API queda en `http://localhost:3000/api`.

   El frontend espera la API en esa dirección: deje `PORT` vacío o en 3000, y `CORS_ORIGIN` en `http://localhost:4200`. Para usar otra, cambie [api-url.ts](frontend/src/app/core/api-url.ts).

| Comando | Qué hace |
|---|---|
| `pnpm start` | Inicia la API y el frontend. La API necesita antes `pnpm build` |
| `pnpm start:dev` | Inicia los dos para desarrollar: se actualizan con cada cambio |
| `pnpm --filter backend start` | Inicia solo la API. Con `--filter frontend`, solo el frontend |
| `pnpm db:setup` | Crea la base si no existe, aplica las migraciones y carga el Anexo A. Repetirlo no duplica ni cambia datos |
| `pnpm db:reset` | **Borra todo el esquema `public` de la base**, lo crea otra vez y carga el Anexo A |
| `pnpm outbox:redeliver ID` | Entrega otra vez el mensaje de pago de una negociación, para comprobar que no se paga dos veces |
| `pnpm payments:list` | Muestra los pagos ejecutados por negociación. Termina con error si alguna tiene más de uno, o si un pago no corresponde a ninguna |
| `pnpm openapi:generate` | Escribe la documentación de la API en `docs/openapi.json`. No necesita base de datos ni `.env` |

### Qué se puede hacer en el frontend

- **Proveedor:** ver el cupo de su pagador y sus facturas, seleccionar las elegibles, cotizarlas y confirmar. Las no elegibles muestran el motivo. En "Negociaciones" ve su lista y el detalle de cada una, con su línea de tiempo, y puede cancelar una confirmada antes de que empiece el pago.
- **Operador:** ver las negociaciones de todos los proveedores, filtrarlas por estado, y reintentar o cerrar las que tienen el pago fallido.
- **Estado al día:** mientras una negociación está confirmada o con el pago en proceso, su detalle se actualiza solo cada 2 segundos.
- **Resultado desconocido:** si al confirmar, cancelar, reintentar o cerrar falla la red o se recarga la página, se puede consultar el estado o reintentar con la misma clave. La operación nunca se hace dos veces.
- **Sesión:** se conserva al recargar y dura 30 minutos. Cada pestaña tiene la suya.

## Usuarios de prueba

| Usuario | Rol | Proveedor |
|---|---|---|
| `proveedor1@demo.test` | `SUPPLIER` | S-001 |
| `proveedor2@demo.test` | `SUPPLIER` | S-002 |
| `operador@demo.test` | `OPERATOR` | n/a |


## Ejemplos de uso

```bash
curl -i http://localhost:3000/api/health
```

Responde `200` con `{"status":"ok"}`, o `503` con la cabecera `Retry-After` si la base de datos no está disponible.

Para ingresar, use un usuario de prueba y la contraseña que puso en `SEED_USER_PASSWORD`:

```bash
curl -i http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"proveedor1@demo.test","password":"SU_CONTRASEÑA"}'
```

Responde `200` con `accessToken`, que dura 30 minutos, y con el correo, el rol y el proveedor del usuario. Las demás rutas lo reciben en la cabecera `Authorization: Bearer TOKEN`.

Con el token de un proveedor se consultan sus facturas y el cupo del pagador:

```bash
curl -H "Authorization: Bearer TOKEN" "http://localhost:3000/api/invoices?page=1&pageSize=20"
curl -H "Authorization: Bearer TOKEN" http://localhost:3000/api/credit-lines/P-001
```

Cada factura indica si es elegible y, si no lo es, un solo motivo en `ineligibilityReason`. El cupo trae límite, reservado, utilizado y disponible. El dinero viaja como texto con dos decimales.

Para cotizar se envían solo los identificadores y una clave nueva, que debe ser un UUID:

```bash
curl -X POST http://localhost:3000/api/negotiations \
  -H "Authorization: Bearer TOKEN" \
  -H "Idempotency-Key: $(node -p 'crypto.randomUUID()')" \
  -H "Content-Type: application/json" \
  -d '{"invoiceIds":["INV-001","INV-002"]}'
```

Responde `201` con el desglose por factura, los totales y la vigencia. Si alguna factura no se puede negociar, responde `422` con un motivo por factura.

Para confirmar se usa el `id` de la cotización y otra clave nueva:

```bash
curl -X POST http://localhost:3000/api/negotiations/ID/confirm \
  -H "Authorization: Bearer TOKEN" \
  -H "Idempotency-Key: $(node -p 'crypto.randomUUID()')"
```

Responde `202` con el estado `CONFIRMED`: el cupo y las facturas quedan reservados. Si se pierde la respuesta, repita con la misma clave.

El pago sale solo, unos 15 segundos después: la negociación pasa a `DISBURSED` y el detalle muestra el identificador del pago en `treasuryPaymentId`.

Si tesorería falla o no responde, se intenta hasta 3 veces, y antes de cada reintento se consulta si el pago ya se hizo. La línea de tiempo muestra cada falla y cada consulta. Si no se logra pagar, termina en `DISBURSEMENT_FAILED`, con el cupo y las facturas reservados.

Antes de que empiece el pago, el proveedor puede cancelarla. El cupo y las facturas quedan libres para otra cotización:

```bash
curl -X POST http://localhost:3000/api/negotiations/ID/cancel \
  -H "Authorization: Bearer TOKEN" \
  -H "Idempotency-Key: $(node -p 'crypto.randomUUID()')"
```

Para consultar sus negociaciones, o una con su línea de tiempo:

```bash
curl "http://localhost:3000/api/negotiations?page=1&pageSize=20" -H "Authorization: Bearer TOKEN"
curl http://localhost:3000/api/negotiations/ID -H "Authorization: Bearer TOKEN"
```

El operador usa las mismas dos rutas, con su token, y ve las de todos los proveedores. Las que fallaron se buscan con `status`:

```bash
curl "http://localhost:3000/api/negotiations?status=DISBURSEMENT_FAILED" -H "Authorization: Bearer TOKEN"
```

Una que falló se reintenta con `retry` o se cierra con `close`:

```bash
curl -X POST http://localhost:3000/api/negotiations/ID/retry \
  -H "Authorization: Bearer TOKEN" \
  -H "Idempotency-Key: $(node -p 'crypto.randomUUID()')"
```

- **Reintentar** responde `202` y abre otro ciclo de hasta 3 intentos. Primero consulta: si el pago ya existía, termina en `DISBURSED` sin pagar otra vez.
- **Cerrar** consulta a tesorería y, solo si no hay pago, responde `200` y libera el cupo y las facturas. Si hay pago responde `409 PAYMENT_ALREADY_EXECUTED`: use `retry`. Si tesorería no responde, `503 TREASURY_STATUS_UNKNOWN`: repita más tarde con la misma clave.

La colección [early-payment.postman_collection.json](docs/requests/early-payment.postman_collection.json) se importa en Postman. Su variable `baseUrl` apunta a `http://localhost:3000/api`.

Antes de usar la carpeta de ingreso, cree en Postman la variable **global** `seedUserPassword` con la contraseña de los usuarios de prueba. Cada ingreso guarda su token en otra global: `supplier1Token`, `supplier2Token` u `operatorToken`. Las globales no se exportan con la colección. No guarde como ejemplo la respuesta de un ingreso correcto: el token quedaría en el archivo.

Las demás carpetas usan esos tokens, así que ejecute antes la de ingreso. Repítala después de cada `pnpm db:reset`, porque los usuarios se crean de nuevo. Hay una por escenario: de `ES-01` a `ES-12`. Los resultados que comprueban suponen `BUSINESS_CLOCK_START` en `2026-03-02T10:00:00-05:00`.

- `ES-01` espera hasta que el pago termina, unos 20 segundos.
- `ES-06`, `ES-07` y `ES-08` cambian la respuesta de tesorería. Antes de la primera, ejecute `pnpm db:reset` para tener cupo. Antes de cada una, reinicie la API con su modo en `TREASURY_MODE` y repita la carpeta de ingreso. Cada una espera el resultado, menos de un minuto. Al final, vuelva a `OK`.

  | Carpeta | `TREASURY_MODE` | Termina en |
  |---|---|---|
  | `ES-06` | `TRANSIENT_ERROR`, con 2 fallas | `DISBURSED`, al tercer intento |
  | `ES-07` | `TIMEOUT_AFTER_SUCCESS` | `DISBURSED`, después de consultar |
  | `ES-08` | `PERMANENT_REJECTION` | `DISBURSEMENT_FAILED` con el cupo reservado; el operador la cierra y todo se libera |

- `ES-09` usa la negociación pagada en `ES-01`. Entre sus dos solicitudes, ejecute `pnpm outbox:redeliver` con el identificador que muestra la primera, y al final `pnpm payments:list`.
- `ES-10` también usa la negociación pagada en `ES-01`: ejecútela después, antes de reiniciar los datos.
- `ES-01`, `ES-03` y `ES-05` usan facturas y cupo. Para repetirlas, ejecute antes `pnpm db:reset`. Si ejecuta `ES-05` sola después de reiniciar los datos, el disponible queda en 20000.00.
- `ES-11` incluye el token alterado. El vencido se comprueba en las pruebas e2e, porque la colección no guarda tokens.
- `ES-12` necesita que pase el tiempo: ejecute su primera solicitud, reinicie la API con `BUSINESS_CLOCK_START` en `2026-03-02T12:00:00-05:00` y ejecute la segunda. Al terminar, vuelva a la hora original.

## Pruebas

```bash
pnpm lint
pnpm build
pnpm test
pnpm test:e2e
```

Estos comandos incluyen los dos paquetes. Las pruebas e2e del frontend requieren Google Chrome y simulan la API. Inician el frontend si no está encendido.

Para probar el ingreso de los tres usuarios contra la API real, enciéndala y ejecute `pnpm test:smoke`. Solo consulta datos, y toma `SEED_USER_PASSWORD` de `.env`.

Las pruebas e2e del backend usan la base de `DATABASE_URL`, pero en un esquema propio llamado `test`, que crean ellas mismas. No tocan los datos de `public`. Fijan su propio reloj y su propia configuración: de `.env` solo toman `DATABASE_URL`.

## Supuestos

| # | Tema | Supuesto | Razón |
|---|---|---|---|
| 1 | Factura ajena | Se informa igual que una inexistente: `INVOICE_NOT_FOUND` | Otro motivo revelaría que existe |
| 2 | Motivo de rechazo | Uno por factura: el primero que aplica en un orden fijo | El enunciado pide el motivo de cada factura |
| 3 | Vigencia de la cotización | 15 minutos o el fin de su fecha valor, lo primero | Una cotización de las 23:59 vence a medianoche; una de un sábado conserva sus 15 minutos |
| 4 | Cambio de tasa | Al confirmar se respetan los valores cotizados | RN-11 |
| 5 | Cotización vencida | Confirmar la rechaza sin escribir; un proceso periódico la pasa a `EXPIRED` | ES-12 pide que no haya efectos |
| 6 | Cupo al simular | Cotizar no valida el cupo; confirmar sí | Simular no reserva nada |
| 7 | Reloj configurable | `BUSINESS_CLOCK_START` es obligatoria: una fecha con zona horaria, desde la que el reloj avanza, o `real`. JWT, reintentos y claves usan siempre la hora real | Sin valor por defecto, nadie opera con una hora que no eligió. Con la hora congelada nunca vencería una cotización |
| 8 | Zona horaria | `America/Bogota`, UTC-5 | Coincide con los ejemplos |
| 9 | Ingreso | No exige JWT ni `Idempotency-Key` | Es la ruta que entrega el token y no cambia datos de negocio |
| 10 | Documentación de la API | Archivo `docs/openapi.json`, sin ruta publicada | Solo la ruta de salud y el ingreso no exigen JWT |
| 11 | Alcance de la clave | Única por usuario, en todas las operaciones | Usarla en otra operación es "otro contenido" |
| 12 | Espera antes de pagar | Configurable, después de confirmar. Se cuenta en hora real, igual que la reserva de un intento | Sin ella, casi nunca se podría cancelar. El reloj de negocio vuelve a su hora inicial al reiniciar la API |
| 13 | Cierre del operador | Se consulta a tesorería; si pagó, no responde o hubo otro reintento durante la consulta, no se cierra | Evita liberar el cupo de una negociación pagada |
| 14 | INV-007 | Está `NEGOTIATED` aunque el utilizado es 0,00 | Se respetan los datos del Anexo A |
| 15 | Cupo visible | Un proveedor consulta el cupo solo de pagadores de sus facturas | Necesita verlo sin exponer otros |
| 16 | Negociación activa | Lo es en `CONFIRMED`, `DISBURSING` o `DISBURSEMENT_FAILED`; en `QUOTED`, no | Simular no reserva nada. Una factura puede estar en varias cotizaciones, y gana la primera que se confirme |
| 17 | Intentos de pago | Cuentan las solicitudes de pago, no las consultas. Si el operador reintenta, empieza otro ciclo de hasta 3 con la misma referencia | RN-16 no aclara si consultar cuenta como intento |
| 18 | Rechazos guardados | Si confirmar falla por falta de cupo, repetir con la misma clave devuelve el mismo rechazo aunque luego se libere cupo. Para intentarlo de nuevo se usa una clave nueva. Un 413 o un 429 no se guardan: se reintenta con la misma clave | RN-18: misma clave y mismo contenido, misma respuesta |
| 19 | Momento del pago | Se envía cuando llega la fecha valor y solo en día hábil, también en los reintentos. Mientras espera sigue `CONFIRMED`, o `DISBURSING` si es un reintento. Consultar a tesorería se puede cualquier día. La fecha valor y el neto no cambian | El descuento se calcula desde la fecha valor: pagar antes daría días sin cobrar. RN-11 pide usar los valores de la cotización |
| 20 | Usuarios de prueba | Su contraseña se define en `.env` y la semilla guarda solo el hash | Así no queda ninguna credencial en el repositorio |
| 21 | Base de datos caída | La API arranca igual, y la ruta de salud responde `503` hasta que la base vuelva | Se recupera sola, y quien la vigila ve la causa |
| 22 | Límite de solicitudes | Por minuto: 300 escrituras y 600 consultas por usuario, sumando todas las rutas, y 10 ingresos por IP, contando también los correctos | El enunciado no lo pide, pero sin límite se podrían probar contraseñas sin freno |
| 23 | Cambio de rol | Se aplica al vencer el token, en 30 minutos como máximo | El rol viaja en el token, así no se consulta la base en cada solicitud |
| 24 | Ruta sin rol declarado | Responde 403 a todos los usuarios | Si alguien olvida declararlo, la ruta queda cerrada, no abierta |
| 25 | Lista de facturas | Incluye las no elegibles, con su motivo, ordenadas por identificador. 20 por página, máximo 50 | RF-01 pide el motivo, y el proveedor necesita saber por qué no puede usar una factura |
| 26 | Elegibilidad en la lista | Se calcula al consultar, con la fecha valor de ese momento | El plazo cambia cada día: una factura elegible hoy puede no serlo mañana |
| 27 | Solicitudes idénticas a la vez | La segunda espera a la primera hasta 2 segundos y recibe la misma respuesta. Si no termina, recibe 409 `REQUEST_IN_PROGRESS` y puede repetir con la misma clave | El enunciado pide distinguir una solicitud idéntica en proceso |
| 28 | Rechazo repetido | Conserva estado, código, mensaje y detalle. La correlación y la hora son las de cada solicitud | Así se encuentra cada solicitud en los logs |
| 29 | Lote de un solo pagador | Una cotización que mezcla pagadores se rechaza completa, con el motivo `MIXED_PAYERS` | El cupo es del pagador: un lote con dos necesitaría dos cupos |
| 30 | Cotización repetida | Con la misma clave devuelve la respuesta original, también los segundos restantes de ese momento | RN-18: misma clave y mismo contenido, misma respuesta |
| 31 | Segunda confirmación con otra clave | Recibe 409 `NEGOTIATION_NOT_CONFIRMABLE`, sin otra reserva | La negociación ya no está en `QUOTED` |
| 32 | Cotización en el instante de su vencimiento | Ya está vencida, aunque ninguna tarea la haya marcado `EXPIRED` | La respuesta no debe depender de cuándo pase esa tarea |
| 33 | Cotización vencida que aún se ve `QUOTED` | Una tarea las pasa a `EXPIRED` cada minuto. Mientras tanto, el detalle la muestra con 0 segundos restantes | Consultar no cambia datos, y confirmarla ya se rechaza |
| 34 | Quién hizo cada cambio | La línea de tiempo muestra el identificador del usuario, o `SYSTEM` si fue una tarea, y no el correo | Un proveedor no necesita conocer el correo de un operador |
| 35 | Lista de negociaciones | De la más reciente a la más antigua, sin facturas ni línea de tiempo: están en el detalle. 20 por página, máximo 50 | Lo más reciente es lo que el proveedor suele buscar |
| 36 | API apagada durante un pago | Al volver, espera hasta 30 segundos, consulta a tesorería y paga solo si no hay pago, con el mismo número de intento. Si ese día no es hábil, consulta y deja el pago para el siguiente día hábil | No se sabe si el pago alcanzó a salir. Consultar no mueve dinero |
| 37 | Mensaje de pago repetido | Si el pago está en curso o terminado, no hace nada | La entrega es al menos una vez: puede haber repetidos |
| 38 | Consulta sin respuesta | No se paga: se espera y se consulta otra vez. A la tercera sin respuesta, o si ya van 3 intentos, termina en `DISBURSEMENT_FAILED` | Sin un límite quedaría en `DISBURSING` para siempre. El operador empezará por otra consulta |
| 39 | Error inesperado al pagar | Se trata como resultado desconocido, igual que una falta de respuesta | No se sabe si el pago alcanzó a salir |
| 40 | Resultado de cada intento | Un intento sin respuesta queda `UNKNOWN` aunque la consulta encuentre el pago. La línea de tiempo muestra cómo se resolvió | El registro dice lo que se supo en ese momento |
| 41 | Fallas simuladas | `TRANSIENT_ERROR` cuenta sus fallas en memoria: al reiniciar la API empieza de nuevo. Los intentos están en la base y no se pierden | Representa un sistema externo |
| 42 | Reintento del operador | Se acepta cualquier día. La consulta se hace ese mismo día y el pago, en día hábil. El intento del ciclo nuevo se cuenta desde que se reintenta, y queda `SUCCEEDED` si la consulta encuentra el pago | Resuelve antes el caso de un pago que ya existía |
| 43 | Consulta de un cierre | Queda en los logs, no en la línea de tiempo | Un cierre rechazado no cambia nada |
| 44 | Proveedor de cada negociación | La lista, el detalle y la cotización incluyen `supplierId` | El operador necesita saber de quién es cada una |
| 45 | Sesión en el navegador | El token se guarda en `sessionStorage`. Al recargar o cambiar de pantalla, el frontend revisa si ya venció según la duración que dio la API | Conserva la sesión al recargar y se borra al cerrar la pestaña. La API sigue siendo la que rechaza el token |
| 46 | Selección de facturas | Muestra cuántas hay, sin sumar valores. Se conserva al cambiar de página y se pierde al recargar | El dinero lo calcula el backend, al cotizar |
| 47 | Reintentos del navegador | Solo las consultas se repiten solas, 2 veces, si falla la red o la API responde 429 o 503 | Repetir una escritura sin control podría duplicarla |
| 48 | Operación sin respuesta | Su clave se guarda en la pestaña antes de enviarla, y solo se borra con una respuesta definitiva. Mientras una confirmación, cancelación, reintento o cierre no se resuelva, todas las pantallas llevan a esa operación. Cotizar no bloquea, porque no reserva nada | Una nueva clave podría ocultar que la primera sí llegó |
| 49 | Operación sin respuesta al terminar la sesión | "Cerrar sesión" la borra. Si el token vence, se conserva solo para el mismo usuario | Otro usuario de la misma pestaña no debe verla, pero quien la envió necesita saber qué pasó |
| 50 | Tiempo restante en pantalla | Parte de los segundos que envía la API y descuenta el tiempo transcurrido, sin mirar la fecha del equipo. Decide la API | La hora del equipo puede estar mal, y el reloj de negocio puede estar en otra fecha |
| 51 | Cotización en cero sin saber si se confirmó | Se puede consultar o reintentar. Solo se ofrece cotizar otra vez cuando la consulta muestra que venció sin confirmarse | La confirmación pudo llegar a tiempo |
| 52 | Consulta sin cambios | La pantalla dice "Todavía no hay cambios" y permite consultar otra vez, reintentar con la misma clave o seguir. Al seguir, se puede elegir otra acción | La solicitud puede seguir en camino, pero nadie debe quedar bloqueado |
| 53 | Autor de cada cambio | La línea de tiempo muestra el rol: proveedor, operador del banco o sistema | La API guarda el identificador del usuario, y mostrarlo no ayuda a quien lee |
| 54 | Lista de negociaciones | Se consulta al entrar, filtrar o cambiar de página. Solo el detalle se actualiza solo | Evita consultas continuas de datos que casi no cambian |
| 55 | Hora en pantalla | Siempre la de Bogotá (UTC-5), sin importar el equipo | Es la zona del negocio, y así coincide con la fecha valor |
| 56 | Negociación atascada en `DISBURSING` | Es la que lleva 5 minutos sin eventos nuevos y no espera un reintento ni un día hábil. Cada minuto se avisa en los logs, sin cambiar nada | Los reintentos ya son automáticos. Si aun así no avanza, debe revisarla una persona: forzar un estado podría ocultar un pago hecho |
| 57 | Base de datos con Docker | Es propia y no publica su puerto. No usa el PostgreSQL del equipo | Docker es una alternativa: probarla no debe tocar los datos de quien ya usa pnpm |

## Limitaciones

- La auditoría se protege con triggers. El dueño de las tablas podría desactivarlos; en producción, la aplicación usaría un usuario de base de datos sin ese permiso.
- La tesorería es simulada y comparte la base de datos local.
- La tarea que detecta negociaciones atascadas corre dentro de la API: si está apagada, no avisa. Solo mira `DISBURSING`; una que no sale de `CONFIRMED` no se detecta.
- No hay hora de corte: el día cambia a medianoche de UTC-5. Un banco real suele cerrar los pagos antes.
- Si un pago falla y sale días después, el proveedor recibe el neto cotizado, sin compensación por la demora. En una operación real lo definiría el contrato.
- Si `BUSINESS_CLOCK_START` es una fecha, el reloj vuelve a ella al reiniciar el backend. Una cotización anterior al reinicio podría durar más de 15 minutos. Con `real` no ocurre.
- Por lo mismo, después de reiniciar con una fecha simulada, la línea de tiempo puede mostrar una hora anterior a la del paso previo, y la lista de negociaciones puede no quedar de la más reciente a la más antigua. Los pasos sí conservan su orden, y la base guarda también la hora real de cada uno. Con `real` no ocurre.
- El límite de solicitudes se cuenta en la memoria de cada instancia: con varias, el límite real se multiplica, y al reiniciar vuelve a cero. En AWS lo complementaría WAF.
- Con Docker, quien controla Docker en el equipo puede ver las variables de los contenedores. En AWS los secretos estarían en Secrets Manager.
- No hay cierre de sesión en el backend: "Cerrar sesión" borra el token del navegador, pero ese token sirve hasta que vence.

