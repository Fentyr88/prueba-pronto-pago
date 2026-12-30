# Uso de IA

Registro cronológico de las interacciones relevantes.

---

## Fase 0. Preparación (2026-12-29)

### Plan y diseño inicial

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (versión consolidada con los ajustes de esta fase):

  ```text
  Lee todo .claude/rules/. technical-test.md es el enunciado y la fuente de
  verdad: si otra regla lo contradice, gana el enunciado. clean-code.md,
  backend-nestjs.md y frontend-angular.md son reglas genéricas mías.

  CREA, en inglés:
  1. business-rules.md, a partir del enunciado: reglas críticas, estados, modelo
    de datos, contrato HTTP, códigos de error y una prueba por cada escenario
    ES-01 a ES-12.
  2. workflow.md: las fases, cada una con su criterio de terminado.
  3. CLAUDE.md: índice de reglas y reglas de trabajo.

  CREA, en español, para completarlos en cada fase:
  README.md, ARCHITECTURE.md, BUSINESS_SUMMARY.md y AI_USAGE.md.

  DECISIONES:
  - Node 22.20.0, NestJS 11, Prisma 6.19.3 exacto, PostgreSQL, Angular 21, pnpm.
  - Dinero: numeric(14,2), Decimal HALF_UP, montos como string en JSON.
  - Cupo: UPDATE condicional y CHECK. Facturas: índice único parcial.
  - Idempotencia: clave, hash, efecto y respuesta en una sola transacción;
    clave única por usuario y vigencia de 24 horas.
  - Outbox en PostgreSQL con FOR UPDATE SKIP LOCKED, sin broker externo.
  - Tesorería nunca se llama dentro de una transacción. Una referencia de pago
    fija por negociación. Resultado desconocido: consultar antes de reintentar.
  - No cerrar una negociación si tesorería pagó o su estado es desconocido.
  - Factura ajena o inexistente: mismo motivo, INVOICE_NOT_FOUND.
  - El reloj de negocio arranca en la hora configurada y avanza; JWT, reintentos
    y vigencia de las claves usan la hora real.
  - Espera configurable antes del desembolso, para permitir cancelar.
  - La cotización vence a los 15 minutos o al terminar su fecha valor.

  FASES: base de datos, base NestJS, cálculo, autenticación, facturas,
  idempotencia, cotización, confirmación, consulta y cancelación, tesorería y
  worker, reintentos, operador, frontend en tres partes, Docker, revisión
  crítica y documentación final.

  REGLAS DE TRABAJO:
  - Una sola fase a la vez; al terminar, reporta y detente.
  - Las pruebas van dentro de la misma fase y antes del código.
  - Un solo Husky en la raíz, con gitleaks, y un ESLint por proyecto.
  - No agregues nada que el enunciado no pida.
  - Nunca escribas secretos ni datos reales.

  CRITERIOS DE ACEPTACIÓN:
  - Cada regla RN y cada escenario ES tiene su lugar en el diseño.
  - Los vectores del Anexo B y los casos de borde dan el valor exacto.
  - Toda ambigüedad queda como supuesto en el README, con su razón.
  ```

- **Objetivo y contexto:** dejar las reglas, el diseño y las fases definidos antes de programar. Entregué a la IA el enunciado y tres archivos de reglas genéricas que yo ya había construido: `clean-code.md`, `backend-nestjs.md` y `frontend-angular.md`.

- **Resultado:**

  | Archivo | Origen |
  |---|---|
  | `technical-test.md` | La IA pasó el PDF del enunciado a Markdown |
  | `business-rules.md` | La IA lo creó a partir del enunciado |
  | `workflow.md` | La IA lo creó con las fases que acordamos |
  | `clean-code.md` | Mío, sin cambios |
  | `backend-nestjs.md` y `frontend-angular.md` | Míos; la IA los adaptó a este enunciado y los acortó |
  | `CLAUDE.md`, README, ARCHITECTURE y BUSINESS_SUMMARY | Borradores de la IA, que se completan en cada fase |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Reglas de negocio | Releí las que la IA estructuró a partir del enunciado. Acepté las que cubren vacíos, como no cerrar una negociación si tesorería ya pagó, y pedí reforzar el control del pago único: un comando que lista los pagos y busca duplicados, y el rechazo de una referencia repetida con otro monto | El enunciado no define esos casos, y un pago duplicado puede invalidar la entrega |
  | Idempotencia | Decidí guardar la clave con el hash del contenido, el efecto y la respuesta en una sola transacción | Un `UNIQUE` solo no basta: no detecta otro contenido ni devuelve la respuesta original |
  | Fases | Propuse dividir el trabajo en más de 10 fases: primero la base de datos, luego la base del backend y después los escenarios agrupados. La IA armó la lista, la revisé y agregué una opcional para Docker | Revisar cada fase antes de seguir y hacer commits pequeños |
  | Reglas de backend y frontend | Pedí incluir pruebas unitarias y e2e con AAA | Las unitarias comprueban los cálculos; las e2e, el cupo y la concurrencia con PostgreSQL real |
  | Día del pago | Decidí que todo pago, también los reintentos, salga solo en día hábil. Consultar a tesorería se puede cualquier día, y el neto cotizado no cambia | Una sola regla para todos los pagos. Consultar no mueve dinero, y RN-11 pide usar los valores de la cotización |
  | Reinicio de datos | Decidí incluir `pnpm db:reset`, que recrea la base y carga la semilla. | Los escenarios gastan las mismas facturas y el mismo cupo: después de ES-01, ES-05 ya no deja 20.000,00 disponibles. Borrar filas no sirve, porque la auditoría lo impide |
  | Reloj configurable | Acepté que arranque en la hora fijada y avance | Congelado, ninguna cotización vencería y ES-12 no se podría probar |

- **Cómo lo verifiqué:**
  - Leí completos todos los archivos que generó la IA, los revisé y volví a leerlos después de los ajustes.
  - Leí los supuestos del README uno por uno y pregunté los que no entendía. De ahí salieron cambios.
  - Al releer RN-19 identifiqué que la ruta de ingreso también debe ser pública, aunque la regla solo exceptúa la de salud: es la que entrega el JWT. El diseño ya lo recoge en el supuesto 9 del README.
  - Leí las reglas de calidad y noté que Husky solo aparecía en el backend. Quedó uno solo en la raíz, con un ESLint por proyecto.
  - Revisé que las reglas del frontend cubrieran lo que pide el enunciado: carga, errores, moneda, vista móvil y accesibilidad.

---

## Fase 1. Workspace, calidad y base de datos (2026-12-29)

### Modelo de datos, migración y semilla

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 1 de workflow.md. Antes de planear, lee backend-nestjs.md.

  - Usa mi PostgreSQL local, base pronto_pago. Nada de Docker: es de la fase 16.
  - La conexión se lee de un .env que yo creo. En .env.example coloca solo los nombres de las variables, sin valores. No leas ni muestres .env.
  - El frontend se crea en la fase 13.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando un comando cargue el Anexo A, db:reset lo restaure, y la base rechace un cupo negativo, una factura reservada dos veces y cambios en la auditoría.

  Al final agrega la fase 1 en AI_USAGE.md, con el formato de la fase 0 y este prompt literal.
  ```

- **Objetivo y contexto:** dejar una base de datos que proteja por sí misma el cupo, las reservas y la auditoría, y los controles de calidad activos antes de programar la API. La IA partió de las reglas de la fase 0 y de un plan que aprobé después de pedir un cambio.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Workspace | Monorepo pnpm con el paquete `backend/` y versiones exactas |
  | Calidad | Husky, gitleaks, commitlint, lint-staged, Prettier y ESLint |
  | Base de datos | 15 tablas. Los CHECK, los índices parciales y los triggers se agregaron con SQL en la migración, porque schema.prisma no los puede expresar |
  | Datos | Semilla del Anexo A. `pnpm db:setup` la carga y `pnpm db:reset` la restaura |
  | Pruebas | 2 unitarias y 22 e2e contra PostgreSQL real |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | `TRUNCATE` en la auditoría | Rechacé que el plan lo dejara como limitación. Pedí bloquearlo con un trigger y una prueba que lo demuestre. Solo la limpieza de las pruebas, en el esquema `test`, puede desactivarlo | RN-20 exige que la auditoría no se borre |

- **Cómo lo verifiqué:**
  - Revisé el plan antes de aprobarlo y autoricé los comandos uno por uno, en modo manual.
  - Leí `schema.prisma` completo: modelos, enums y relaciones.
  - Generé el diagrama entidad-relación en pgAdmin y volví a revisar cada tabla: qué guarda y por qué existe.
  - Ejecuté los comandos de la semilla y comprobé en pgAdmin los esquemas de `early_payment`.

---

## Fase 2. Base de NestJS (2026-12-29)

### Configuración, errores, correlación, reloj y salud

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 2 de workflow.md. Antes de planear, lee backend-nestjs.md y sigue sus reglas.

  - No adelantes login, JWT, facturas ni cálculos: son de otras fases.
  - Cambio una regla: BUSINESS_CLOCK_START es obligatoria, sin valor por defecto. Acepta una fecha con zona horaria o la palabra real. Actualiza business-rules.md y el README.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - La ruta de salud responda 200, y 503 con Retry-After si la base no está disponible.
  - Los errores tengan el formato estable de business-rules.md, sin detalles internos, y la correlación salga en la respuesta y en los logs.
  - El reloj arranque en la fecha configurada y avance, o use la hora real si se pide.
  - La aplicación no arranque si falta una variable obligatoria o es inválida, y diga cuál sin mostrar su valor.
  - Un comando genere docs/openapi.json, y la colección de Postman pruebe la ruta de salud.

  Al final agrega la fase 2 en AI_USAGE.md, con el formato de la fase 1 y este prompt literal.
  ```

- **Objetivo y contexto:** tener una API que arranque con configuración validada, errores estables, correlación y reloj de negocio, para que las fases siguientes solo agreguen reglas de negocio. La IA partió de mis reglas de backend y de un plan que aprobé después de pedir dos cambios.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Configuración | Validación al arrancar: 3 variables obligatorias para la API y 4 ajustes técnicos con valor por defecto |
  | Errores | Catálogo de códigos y un único filtro. Agregó `INTERNAL_ERROR` y `CONFLICT`, que mis reglas pedían sin darles código |
  | Trazabilidad | Correlación en la respuesta, en los errores y en los logs JSON |
  | Reloj | `ClockService`, que arranca en la fecha configurada y avanza, o usa la hora real |
  | Salud | `GET /api/health`, con respuestas 200 y 503 |
  | Documentación | `pnpm openapi:generate` y la colección de Postman con la carpeta de salud |
  | Pruebas | 26 unitarias y 17 e2e nuevas. En total, 28 y 39 |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Reloj obligatorio | Cambié la regla: `BUSINESS_CLOCK_START` no tiene valor por defecto | Un valor supuesto ocultaría un error de configuración |
  | Configuración de las pruebas | Pedí que fijen su propio reloj, CORS y configuración, y que de `.env` solo tomen `DATABASE_URL` | Deben dar lo mismo aunque `BUSINESS_CLOCK_START` sea `real` |

- **Cómo lo verifiqué:**
  - Ejecuté los comandos de la fase y revisé su resultado.
  - Revisé el esquema de OpenAPI generado en `docs/openapi.json`.
  - Ejecuté la colección de Postman y guardé en ella los casos de éxito y de error.

---

## Fase 3. Cálculo (2026-12-30)

### Fecha valor, plazo, tasa, descuento, comisión, neto y totales

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 3 de workflow.md. Antes de planear, lee backend-nestjs.md y sigue sus reglas.

  - Solo funciones puras de cálculo: fecha valor, plazo, tasa, descuento, comisión, neto y totales. Sin rutas ni consultas a la base.
  - Las tasas y los festivos llegan como parámetros, no se escriben en el código.
  - No adelantes la elegibilidad: es de la fase 5.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - Los tres vectores del Anexo B den exacto, comparados como texto.
  - Pasen los vectores a mano y los límites de business-rules.md §2.
  - Los totales de un lote sumen valores ya redondeados.
  - La fecha valor use el día de Bogotá: 23:59 y 00:00 dan días distintos, aunque la máquina tenga otra zona horaria.
  - Los valores esperados de las pruebas salgan del enunciado o de una cuenta a mano, nunca del código.

  Al final agrega la fase 3 en AI_USAGE.md, con el formato de la fase 2 y este prompt literal.
  ```

- **Objetivo y contexto:** tener el cálculo financiero exacto y probado antes de usarlo en facturas y cotizaciones. La IA partió de RN-01 a RN-07, del Anexo B y de los vectores de `business-rules.md`, con un plan que aprobé y que mostraba la cuenta de cada valor esperado.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Fechas | Día de Bogotá, fecha valor según los festivos recibidos y plazo en días calendario |
  | Tasa | Búsqueda en la tabla recibida. Fuera de ella no hay tasa |
  | Dinero | Descuento, comisión y neto por factura, y totales que suman valores ya redondeados |
  | Pruebas | 39 unitarias nuevas. En total, 67 unitarias y 39 e2e. Las unitarias corren como si la máquina estuviera en Tokio |
  | Errores puestos a propósito | Con redondeo a mitad par fallaron 3 pruebas, y al usar la zona horaria de la máquina, otras 3 |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Tasas y festivos | Pedí que lleguen como parámetros, no escritos en el código | Están en la base y pueden cambiar. Si estuvieran en el código, habría que modificarlo cada vez |
  | Valores esperados | Pedí que salgan del enunciado o de una cuenta a mano, nunca del código | Si salieran del código, la prueba pasaría aunque el cálculo estuviera mal |

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas con los vectores de referencia del Anexo B y comprobé que los valores coinciden.
  - Revisé el código de las funciones puras y de sus pruebas.

---

## Fase 4. Ingreso, roles y límite de solicitudes (2026-12-30)

### JWT, permisos por rol y límites por minuto

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 4 de workflow.md. Antes de planear, lee backend-nestjs.md y sigue sus reglas.

  - Ingreso con correo y contraseña, JWT y los roles SUPPLIER y OPERATOR. Usa los usuarios de la carga de datos.
  - No adelantes facturas, cupo ni idempotencia. Prueba los permisos con rutas que existan solo en las pruebas.
  - JWT_SECRET es obligatoria, de al menos 32 caracteres y sin valor por defecto.
  - Validación del ingreso, con expresiones regulares ancladas:
    - Correo: formato válido y máximo 254 caracteres.
    - Contraseña: no vacía, máximo 128 caracteres y sin caracteres de control. No exijas composición: en el ingreso no corresponde.
  - Límite de solicitudes, con variables por minuto:
    - RATE_LIMIT_WRITES_PER_MINUTE (300) y RATE_LIMIT_READS_PER_MINUTE (600), por usuario.
    - RATE_LIMIT_LOGIN_PER_MINUTE (10), por IP.
    - TRUST_PROXY_HOPS (0): cuántos balanceadores hay delante.
    - Salud no se limita.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - Un token ausente, vencido, alterado, firmado con otro secreto o con otro algoritmo responda 401 UNAUTHENTICATED.
  - Un correo que no existe y una contraseña incorrecta den la misma respuesta.
  - Un formato inválido responda 400 VALIDATION_FAILED con el detalle por campo, sin repetir el valor recibido.
  - Un rol equivocado responda 403 FORBIDDEN.
  - Una ruta nueva quede protegida aunque nadie lo indique.
  - Superar un límite responda 429 TOO_MANY_REQUESTS con Retry-After, y el límite de un usuario no afecte a otro.
  - Ninguna contraseña, token o secreto salga en logs, errores, documentación o Postman.
  - business-rules.md, .env.example, README, OpenAPI y la colección de Postman queden al día.

  Al final agrega la fase 4 en AI_USAGE.md, con el formato de la fase 3 y este prompt literal.
  ```

- **Objetivo y contexto:** que las rutas de negocio nazcan protegidas antes de crearlas (RN-19 y los tokens de ES-11). La IA partió de mis reglas de backend y de un plan que aprobé con dos ajustes.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Ingreso | `POST /api/auth/login`, con un JWT de 30 minutos. Un correo que no existe y una contraseña incorrecta responden igual |
  | Permisos | Tres controles globales, en este orden: token, límite y rol. Una ruta sin rol declarado responde 403 |
  | Límites | Por usuario en consultas y escrituras, y por IP en el ingreso. Se cuentan en la memoria de cada instancia |
  | Configuración | `JWT_SECRET` obligatoria y cuatro variables con valor por defecto |
  | Documentación | OpenAPI, y una carpeta de ingreso en Postman que no guarda contraseñas ni tokens |
  | Pruebas | 9 unitarias y 40 e2e nuevas. En total, 76 y 79. La colección de Postman pasó con Newman, 16 de 16 comprobaciones |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Idempotencia tras un 413 o un 429 | Pedí que esas respuestas no se guarden con la clave | Así, tras un 429, el cliente reintenta con la misma clave |
  | Contraseña en el ingreso | Pedí validar solo longitud y caracteres de control, sin exigir composición | En el ingreso no corresponde |
  

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Revisé el esquema de OpenAPI y ejecuté la colección de Postman, con casos de éxito y de error.
  - Revisé el código del ingreso, los permisos y los límites, y sus pruebas.

---

## Fase 5. Facturas con elegibilidad y cupo (2026-12-30)

### Lista de facturas del proveedor y consulta del cupo

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 5 de workflow.md. Antes de planear, lee backend-nestjs.md y sigue sus reglas.

  - Dos rutas de consulta: la lista de facturas del proveedor con su elegibilidad (RF-01) y el cupo del pagador (RF-07).
  - Usa los cálculos de la fase 3 y el reloj de negocio.
  - No adelantes cotización, confirmación ni idempotencia.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - Cada factura no elegible muestre un solo motivo, el primero que aplique en el orden de business-rules.md §3.
  - Con la fecha 2026-03-02: INV-005 dé plazo corto, INV-006 plazo largo, INV-007 ya negociada e INV-013 bloqueada.
  - Una factura de 99.99 no sea elegible y una de 100.00 sí.
  - Un proveedor vea solo sus facturas, y el operador no use esa ruta.
  - El cupo muestre límite, reservado, utilizado y disponible. Si el pagador no existe o el proveedor no tiene facturas con él, la respuesta sea el mismo 404.
  - El dinero viaje como texto con dos decimales, y la lista sea paginada.
  - README, OpenAPI y la colección de Postman queden al día.

  Al final agrega la fase 5 en AI_USAGE.md, con el formato de la fase 4 y este prompt literal.
  ```

- **Objetivo y contexto:** que el proveedor vea qué facturas puede adelantar, el motivo de las que no puede, y cuánto cupo queda disponible (RF-01 y RF-07). Le di a la IA las reglas de elegibilidad de `business-rules.md` y el cálculo de la fase 3, y aprobé su plan antes de que escribiera código.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Elegibilidad | Función pura que devuelve el primer motivo que aplica, o ninguno |
  | Facturas | `GET /api/invoices`, paginada y solo para proveedores |
  | Cupo | `GET /api/credit-lines/:payerId`, para los dos roles |
  | Documentación | OpenAPI, README y una carpeta de Postman |
  | Pruebas | 11 casos unitarios en una tabla y 8 e2e nuevas. En total, 87 y 87. La colección de Postman pasó con Newman, 25 de 25 comprobaciones |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Cupo de un pagador ajeno | Pedí el mismo 404 que para uno inexistente | Si respondieran distinto, un proveedor podría averiguar qué pagadores existen |

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Ejecuté la colección de Postman y revisé las respuestas de facturas y cupo, con casos de éxito y de error.
  - Revisé el código de la elegibilidad y de las dos rutas, y sus pruebas.

---

## Fase 6. Idempotencia (2026-12-30)

### Módulo para repetir escrituras sin duplicar efectos

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 6 de workflow.md. Antes de planear, lee backend-nestjs.md y business-rules.md §7, y sigue sus reglas.

  - Un módulo de idempotencia que usarán cotizar, confirmar, cancelar, reintentar y cerrar.
  - No adelantes ninguna de esas operaciones: pruébalo con una ruta que exista solo en las pruebas.
  - La clave, la operación y la respuesta se guardan en una misma transacción de la base, sin bloqueos en memoria.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - Sin clave responda 400 IDEMPOTENCY_KEY_REQUIRED, y con una clave que no sea UUID, 400 VALIDATION_FAILED.
  - Misma clave y mismo contenido devuelva la misma respuesta, sin efectos nuevos, también con 20 solicitudes en paralelo.
  - Misma clave con otro contenido, o en otra operación, responda 422 IDEMPOTENCY_KEY_REUSED sin efectos.
  - La misma clave usada por dos usuarios no se mezcle.
  - Una solicitud idéntica que espera demasiado responda 409 REQUEST_IN_PROGRESS.
  - Un rechazo de negocio se guarde y se repita igual. Un 400, 401, 403, 404, 413, 429 o 5xx no se guarde.
  - Si algo falla antes de terminar, no quede ni la clave ni el cambio, y se pueda reintentar con la misma clave.
  - Las claves duren 24 horas en hora real, y una tarea periódica borre solo las vencidas.

  Al final agrega la fase 6 en AI_USAGE.md, con el formato de la fase 5 y este prompt literal.
  ```

- **Objetivo y contexto:** tener probada la pieza que evita efectos duplicados antes de crear las escrituras que la usarán (RN-18, ES-03 y ES-04). La IA partió de `business-rules.md` §7 y de un plan que aprobé.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Clave y contenido | Un decorador que exige la clave y calcula el hash de la solicitud |
  | Transacción | Un servicio que guarda la clave, el cambio y la respuesta juntos, o nada |
  | Limpieza | Una tarea que cada hora borra solo las claves vencidas |
  | Pruebas | 8 e2e nuevas, con 10 casos. En total, 87 unitarias y 97 e2e |
  | Errores puestos a propósito | Sin comparar el contenido falló 1 prueba, y con la operación fuera de la transacción fallaron 3 |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Transacción única | Pedí guardar la clave, la operación y la respuesta juntas, sin bloqueos en memoria | Si algo falla, no queda una sin la otra, y funciona con varias instancias |
  | Claves vencidas | Pedí que una tarea periódica las borre en esta fase | Así la tabla no crece sin límite |

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Revisé el código del módulo de idempotencia y sus pruebas.

---

## Fase 7. Cotización (2026-12-30)

### Cotizar un lote de facturas sin reservar nada

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 7 de workflow.md. Antes de planear, lee backend-nestjs.md y business-rules.md, secciones 2, 3, 4 y 7, y sigue sus reglas.

  - Una ruta para cotizar un lote de facturas (RF-02). El cliente envía solo los identificadores.
  - Usa los cálculos, la elegibilidad y la idempotencia que ya existen.
  - No adelantes confirmación, cancelación, consultas de negociaciones ni la tarea que vence cotizaciones.
  - Un lote es de un solo pagador, porque el cupo es del pagador. Si mezcla pagadores se rechaza; anótalo como supuesto en el README.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - ES-02: INV-005, INV-010 e INV-013 se rechacen juntas, con un motivo por factura. La de otro proveedor responda igual que una inexistente. No quede ninguna negociación.
  - ES-04: la misma clave con otras facturas dé error, sin efectos.
  - INV-001 e INV-002 den exacto: descuento 150.00, comisión 62.50 y neto 12288.00, con el detalle, el plazo y la tasa de cada factura.
  - Una lista vacía, con más de 50 o con repetidas responda 400.
  - La cotización quede guardada con sus valores y no reserve cupo ni facturas.
  - Venza a los 15 minutos o al terminar el día de su fecha valor, lo que ocurra primero. Una de las 23:59 vence a medianoche.
  - La respuesta incluya los segundos que quedan de vigencia.
  - Quede registrado quién la creó, cuándo y con qué correlación.
  - README, OpenAPI y la colección de Postman queden al día, con ES-02 y ES-04.

  Al final agrega la fase 7 en AI_USAGE.md, con el formato de la fase 6 y este prompt literal.
  ```

- **Objetivo y contexto:** que el proveedor conozca el valor exacto que recibiría antes de comprometerse (RF-02, ES-02 y ES-04). La IA partió del cálculo, la elegibilidad y la idempotencia de las fases anteriores, y de un plan que aprobé con un ajuste.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Cotización | `POST /api/negotiations`, con el desglose por factura, los totales y la vigencia |
  | Rechazos | Un motivo por factura. Agregó `MIXED_PAYERS` para los lotes con varios pagadores |
  | Registro | La negociación, su detalle y el evento se guardan en una sola transacción |
  | Documentación | OpenAPI, README y las carpetas de Postman de cotización, ES-02 y ES-04 |
  | Pruebas | 4 casos unitarios y 10 e2e nuevos. En total, 91 y 107. La colección de Postman pasó con Newman, 36 de 36 comprobaciones |
  | Error puesto a propósito | Con una sola consulta fuera de la transacción, 20 cotizaciones a la vez dieron 503 y la prueba lo detectó |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Un solo pagador por lote | Pedí rechazar los lotes que mezclan pagadores | El cupo es del pagador |
  | Conexión de la evaluación | Pedí que haga todas sus consultas con la conexión de la transacción | Con otra, varias cotizaciones a la vez podrían agotar las conexiones esperándose entre ellas |

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Ejecuté la colección de Postman, con la cotización, ES-02 y ES-04, y revisé las respuestas.
  - Revisé el código de la cotización y sus pruebas.

---

## Fase 8. Confirmación atómica (2026-12-30)

### Reservar el cupo y las facturas en una sola operación

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 8 de workflow.md. Antes de planear, lee backend-nestjs.md y business-rules.md, secciones 3, 4, 5, 7 y 8, y sigue sus reglas.

  - Una ruta para confirmar una cotización (RF-03). En una sola transacción reserva el cupo y las facturas, y deja la negociación en CONFIRMED.
  - Usa la idempotencia y la elegibilidad que ya existen, siempre con la conexión de la transacción.
  - El cupo se protege en la base, sin bloqueos en memoria.
  - No adelantes el pago ni su mensaje, la cancelación, las consultas de negociaciones ni la tarea que vence cotizaciones.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - ES-03: la misma confirmación dos veces y 20 en paralelo den la misma respuesta y una sola reserva.
  - ES-05: dos proveedores confirman a la vez INV-012 e INV-011. Una se confirma, la otra recibe INSUFFICIENT_CREDIT y el disponible queda en 20000.00.
  - ES-12: una cotización vencida responda QUOTE_EXPIRED, sin efectos.
  - Dos claves distintas para la misma cotización hagan una sola reserva.
  - Dos cotizaciones con una factura en común, confirmadas a la vez: una se confirma y la otra recibe el motivo de la factura, nunca un error 500.
  - Un rechazo no deje nada a medias: ni cupo, ni facturas, ni cambio de estado.
  - Si algo falla antes de terminar, no quede ni la clave ni la reserva.
  - Si la tasa cambia después de cotizar, se usen los valores guardados en la cotización.
  - La negociación de otro proveedor responda el mismo 404 que una inexistente.
  - El cambio de estado y el movimiento de cupo queden registrados, con quién, cuándo y correlación.
  - README, OpenAPI y la colección de Postman queden al día, con ES-03, ES-05 y ES-12.

  Al final agrega la fase 8 en AI_USAGE.md, con el formato de la fase 7 y este prompt literal.
  ```

- **Objetivo y contexto:** que confirmar reserve todo o nada, aunque compitan muchas solicitudes (RF-03, ES-03, ES-05 y ES-12). La IA partió de la cotización, la elegibilidad y la idempotencia de las fases anteriores, y de un plan que aprobé con dos ajustes.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Confirmación | `POST /api/negotiations/:id/confirm`, que responde sin esperar el pago |
  | Cupo | Un `UPDATE` condicional que reserva solo si alcanza, y su movimiento |
  | Facturas | Bloqueo en orden, y una segunda revisión con los valores de la cotización |
  | Documentación | OpenAPI, README y las carpetas de Postman de ES-03, ES-05 y ES-12 |
  | Pruebas | 9 e2e nuevas. En total, 91 unitarias y 116 e2e. La colección de Postman pasó con Newman, 57 de 57 comprobaciones |
  | Errores puestos a propósito | Sin la condición del cupo falló la prueba de ES-05. Sin el bloqueo de facturas, o leyendo sus reservas antes de esperar, falló la de la factura en común |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Lectura de las reservas | Pedí leerlas en una consulta aparte, después de bloquear las facturas | En la misma consulta, la que esperó podría ver los datos de antes de esperar |
  | Reloj de ES-12 en Postman | Pedí reiniciar la API con una hora fija, 12:00, en lugar de "16 minutos después" | Así el resultado no depende de la hora en que se cotizó |

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Ejecuté la colección de Postman, con ES-03, ES-05 y ES-12, y revisé las respuestas.
  - Revisé el código de la confirmación y de la reserva del cupo, y sus pruebas.

---

## Fase 9. Detalle, lista, cancelación y vencimiento (2026-12-30)

### Consultar, cancelar y vencer negociaciones

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 9 de workflow.md. Antes de planear, lee backend-nestjs.md y business-rules.md, secciones 4, 5, 7 y 10, y sigue sus reglas.

  - Tres rutas del proveedor: el detalle de una negociación con su línea de tiempo (RF-04), la lista paginada de las suyas (RF-05) y cancelar una confirmada (RF-06).
  - Una tarea periódica que pase a EXPIRED las cotizaciones vencidas.
  - Usa la idempotencia, los bloqueos y el orden que ya existen.
  - No adelantes el pago ni las rutas del operador: listar todas, filtrar por estado, reintentar y cerrar son de la fase 12.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - El detalle muestre facturas, totales, segundos restantes al día y la línea de tiempo en orden, con quién, cuándo, de qué a qué estado y correlación.
  - Un proveedor vea solo lo suyo. Leer o cancelar una negociación ajena responda el mismo 404 que una inexistente (ES-11).
  - Cancelar una CONFIRMED libere el cupo y las facturas, que se puedan cotizar otra vez, y deje registrados el estado y el movimiento.
  - Cancelar en otro estado responda NEGOTIATION_NOT_CANCELLABLE, sin cambios.
  - Dos cancelaciones a la vez liberen el cupo una sola vez.
  - La tarea venza solo las cotizaciones vencidas, según el reloj de negocio, y deje su registro. Una confirmación simultánea nunca quede vencida.
  - README, OpenAPI y la colección de Postman queden al día.

  Al final agrega la fase 9 en AI_USAGE.md, con el formato de la fase 8 y este prompt literal.
  ```

- **Objetivo y contexto:** que el proveedor consulte solo sus negociaciones y pueda cancelarlas antes del pago (RF-04, RF-05, RF-06 y ES-11), y que las cotizaciones vencidas no queden abiertas. La IA partió de la confirmación de la fase 8 y de un plan que aprobé sin cambios.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Consultas | El detalle con su línea de tiempo y la lista por páginas |
  | Cancelación | `POST /api/negotiations/:id/cancel`, que libera el cupo y las facturas en una transacción |
  | Vencimiento | Una tarea que cada minuto pasa a `EXPIRED` las cotizaciones vencidas |
  | Diferencia con el plan | Un archivo más: las consultas quedaron en su propio servicio, porque el de negociaciones superaba el límite de dependencias de ESLint |
  | Documentación | OpenAPI, README y las carpetas de Postman `Negociaciones` y `ES-11` |
  | Pruebas | 9 e2e nuevas; una se repite para los 7 estados que no se pueden cancelar. En total, 91 unitarias y 131 e2e. La colección de Postman pasó con Newman, 80 de 80 comprobaciones |
  | Errores puestos a propósito | Sin el bloqueo de la negociación falló la prueba de dos cancelaciones, después de corregirla. Sin el salto de bloqueadas falló la de la tarea y la confirmación a la vez |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Rutas del operador | Pedí dejarlas para la fase 12 | Así cada fase es más pequeña y fácil de revisar |
  | Plan | Lo aprobé sin cambios | Ya cubría los casos de dos operaciones a la vez: cancelar dos veces, y vencer una cotización mientras se confirma |

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Ejecuté la colección de Postman, con las carpetas de negociaciones y ES-11, y revisé las respuestas.
  - Revisé el código del detalle, la cancelación y la tarea de vencimiento, y sus pruebas.

---

## Fase 10. Tesorería y pago (2026-12-30)

### Pagar una sola vez, aunque el mensaje se repita o la API se apague

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 10 de workflow.md. Antes de planear, lee backend-nestjs.md, business-rules.md, secciones 5, 6, 8 y 9, y la sección 4.3 del enunciado, y sigue sus reglas.

  - La tesorería simulada en modo OK: paga con una referencia, consulta por esa referencia y registra los pagos ejecutados.
  - El mensaje de pago, que se guarda en la misma transacción de la confirmación.
  - El proceso que toma los mensajes y paga, con entrega al menos una vez.
  - Los comandos pnpm outbox:redeliver y pnpm payments:list.
  - No adelantes los otros modos de tesorería, los reintentos, el resultado desconocido ni las rutas del operador: son de las fases 11 y 12.
  - Muéstrame un plan corto y espera mi aprobación. Explica en él qué pasa si la API se apaga en cada paso del pago.

  Termina cuando:
  - ES-01: INV-001 e INV-002 terminen en DISBURSED, con 12500.50 utilizado, 0.00 reservado, las facturas en NEGOTIATED y un solo pago por el neto, 12288.00.
  - ES-09: el mismo mensaje entregado dos veces, seguidas y a la vez, haga un solo pago y no agregue eventos.
  - Nunca se llame a tesorería dentro de una transacción, y el intento quede guardado antes de la llamada.
  - Si ya hay un intento, nunca se pague sin consultar antes a tesorería.
  - La referencia de pago sea única por negociación, no por intento. Repetirla en tesorería devuelva el pago original.
  - Cancelar y pagar a la vez: solo una ocurre. Cancelar una DISBURSED responda NEGOTIATION_NOT_CANCELLABLE (ES-10).
  - Una negociación confirmada el sábado 2026-03-07 siga en CONFIRMED y se pague el martes 2026-03-10.
  - La espera entre confirmar y pagar sea configurable, para que se pueda cancelar.
  - La correlación de la confirmación llegue a los eventos y logs del pago.
  - payments:list muestre un pago por negociación y falle si hay más de uno.
  - Cada prueba de concurrencia falle si se quita la protección que comprueba.
  - .env.example, README, OpenAPI y la colección de Postman queden al día, con ES-01 y ES-09.

  Al final agrega la fase 10 en AI_USAGE.md, con el formato de la fase 9 y este prompt literal.
  ```

- **Objetivo y contexto:** que cada negociación confirmada se pague una vez, con mensajes repetidos, cancelaciones simultáneas o una caída a mitad del pago (RF-10, ES-01 y ES-09). Pedí que el plan explicara qué pasa si la API se apaga en cada paso. La IA partió de la confirmación y la cancelación de las fases anteriores, y de un plan que aprobé con dos ajustes.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Tesorería | Un simulador que paga con una referencia, la consulta y registra los pagos |
  | Mensaje y proceso | El mensaje se guarda al confirmar. Un proceso lo toma, guarda el intento, paga y guarda el resultado |
  | Comandos | `pnpm outbox:redeliver` y `pnpm payments:list` |
  | Diferencia con el plan | Dos archivos más: el manejo de mensajes quedó en su propio servicio, así el que llama a tesorería no abre transacciones, y los comandos comparten una función |
  | Documentación | `.env.example`, OpenAPI, README y las carpetas de Postman de ES-01 y ES-09 |
  | Pruebas | 13 e2e nuevas; dos se repiten para dos casos. En total, 91 unitarias y 146 e2e. La colección de Postman pasó con Newman, 94 de 94 comprobaciones |
  | Errores puestos a propósito | Fallaron sus pruebas al quitar la revisión del intento abierto, la consulta previa, la revisión del estado al guardar, el bloqueo de la negociación y la espera de la fecha valor |
  | Mensajes repetidos sin pausa | 90 negociaciones y 7925 repeticiones: 90 pagos y ninguna transacción interrumpida |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Orden de bloqueo | Pedí bloquear siempre primero el mensaje y después la negociación | Con órdenes contrarios, un mensaje repetido podría dejar dos transacciones esperándose entre sí |
  | Hora de la espera y de la reserva | Pedí usar hora real, y el reloj de negocio solo para la fecha valor y el día hábil | El reloj de negocio vuelve a su hora inicial al reiniciar la API |
  | Pruebas de concurrencia | Pedí que cada una fallara al quitar la protección que comprueba | En las fases 8 y 9 hubo pruebas que pasaban aunque se quitara el bloqueo |

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Ejecuté la colección de Postman, con ES-01 y ES-09, y revisé las respuestas.
  - Revisé el código del proceso de pago y de la tesorería simulada, y sus pruebas.

---

## Fase 11. Reintentos y resultado desconocido (2026-12-30)

### Reintentar sin pagar dos veces, y no pagar sin saber el resultado

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 11 de workflow.md. Antes de planear, lee backend-nestjs.md, business-rules.md, secciones 5 y 9, y la sección 4.3 del enunciado, y sigue sus reglas.

  - Los otros tres modos de tesorería: TRANSIENT_ERROR, TIMEOUT_AFTER_SUCCESS y PERMANENT_REJECTION, elegidos con TREASURY_MODE y TREASURY_TRANSIENT_FAILURES.
  - Los reintentos con espera creciente y configurable, el resultado desconocido y el paso a DISBURSEMENT_FAILED.
  - Extiende el proceso de pago que ya existe, con sus mismos bloqueos y su mismo orden.
  - No adelantes las rutas del operador: listar, reintentar y cerrar son de la fase 12.
  - Muéstrame un plan corto y espera mi aprobación. Incluye una tabla con cada respuesta de tesorería, qué se guarda y qué se hace después.

  Termina cuando:
  - ES-06: con dos fallas temporales, termine en DISBURSED al tercer intento, con un solo pago.
  - ES-07: si tesorería paga pero no responde, termine en DISBURSED con un solo pago, y la línea de tiempo muestre el resultado desconocido, la consulta y cómo se resolvió.
  - ES-08, primera parte: un rechazo definitivo termine en DISBURSEMENT_FAILED con un solo intento, y el cupo y las facturas sigan reservados.
  - Con tres fallas temporales se haga una última consulta: si no hay pago, termine en DISBURSEMENT_FAILED.
  - Si la consulta tampoco responde, nunca se pague sin saber el resultado.
  - Toda llamada a tesorería tenga un tiempo máximo.
  - Si la API se apaga en medio de un reintento o de un resultado desconocido, al volver se pague una sola vez y no se pierda la cuenta de intentos.
  - Consultar se pueda cualquier día. Pagar, solo en día hábil, y esperar al siguiente no gaste un intento.
  - Cada prueba de concurrencia o de falla deje de pasar si se quita la protección que comprueba.
  - .env.example, README, OpenAPI y la colección de Postman queden al día, con ES-06, ES-07 y ES-08.

  Al final agrega la fase 11 en AI_USAGE.md, con el formato de la fase 10 y este prompt literal.
  ```

- **Objetivo y contexto:** que una falla de tesorería, una respuesta perdida o una caída terminen en un solo pago o en `DISBURSEMENT_FAILED`, nunca en dos pagos (RN-16, RN-17, ES-06, ES-07 y la primera parte de ES-08). Pedí que el plan incluyera una tabla con cada respuesta de tesorería, qué se guarda y qué sigue. La IA partió del proceso de pago de la fase 10, y de un plan que aprobé con un ajuste.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Tesorería | Los modos `TRANSIENT_ERROR`, `TIMEOUT_AFTER_SUCCESS` y `PERMANENT_REJECTION` |
  | Proceso de pago | Consulta antes de cada reintento, espera creciente, tiempo máximo en cada llamada y paso a `DISBURSEMENT_FAILED` |
  | Base de datos | Una migración con dos columnas: las consultas sin respuesta y la fecha desde la que se puede pagar |
  | Línea de tiempo | Un evento por cada falla y por cada consulta |
  | Documentación | `.env.example`, OpenAPI, README, ARCHITECTURE, las reglas y las carpetas de Postman de ES-06, ES-07 y ES-08 |
  | Pruebas | 11 e2e nuevas; tres se repiten para tres casos. En total, 95 unitarias y 163 e2e. La colección de Postman pasó con Newman, 176 de 176 comprobaciones |
  | Pruebas de la fase 10 que cambiaron | Las de una API apagada y la de un proceso lento ahora esperan el evento de la consulta. La de los logs busca `payment_requested`, el nuevo nombre del registro |
  | Errores puestos a propósito | Se alteraron 11 protecciones, una por una, y cada vez falló su prueba. La de la cuenta de intentos hubo que corregirla antes |
  | Mensajes repetidos sin pausa, con errores temporales | 90 negociaciones y 47018 repeticiones: 90 pagos y ninguna transacción interrumpida |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Intento interrumpido un viernes | Pedí que el sábado se consulte y, si no hay pago, se espere al martes 10 y se pague con el mismo número de intento | El plan solo explicaba el caso de un intento ya cerrado. Esperar un día hábil no debe gastar un intento |
  | Consulta sin respuesta | Pedí que nunca se pague sin saber el resultado | RN-17: primero hay que averiguar el estado real |
  | Límite de consultas | Acepté terminar en `DISBURSEMENT_FAILED` a la tercera sin respuesta | Sin un límite, la negociación quedaría en `DISBURSING` para siempre |

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Ejecuté la colección de Postman, con ES-06, ES-07 y ES-08, y revisé las respuestas y la línea de tiempo.
  - Revisé el código de los reintentos y del resultado desconocido, y sus pruebas.

---

## Fase 12. Acciones del operador (2026-12-30)

### Reintentar o cerrar un pago que falló, sin pagar dos veces ni liberar un cupo ya usado

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 12 de workflow.md. Antes de planear, lee backend-nestjs.md y business-rules.md, secciones 5, 7, 9 y 10, y sigue sus reglas.

  - El operador lista todas las negociaciones y filtra por estado (RF-08), ve el detalle de cualquiera, y reintenta o cierra las que fallaron en el desembolso (RF-09).
  - Usa las consultas, la idempotencia y el proceso de pago que ya existen, con el mismo orden de bloqueo: el mensaje antes que la negociación.
  - No agregues pantallas ni otras acciones del operador.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - El operador vea las negociaciones de todos los proveedores y filtre por estado. Un proveedor siga viendo solo las suyas.
  - Reintentar abra un ciclo nuevo de hasta 3 intentos, con la misma referencia, y empiece por consultar a tesorería.
  - Si el pago ya existía, reintentar termine en DISBURSED sin pagar otra vez.
  - Cerrar consulte primero a tesorería, fuera de la transacción. Solo si no hay pago pase a CLOSED y libere el cupo y las facturas (ES-08 completo).
  - Cerrar una que sí se pagó responda PAYMENT_ALREADY_EXECUTED. Si tesorería no responde, TREASURY_STATUS_UNKNOWN. En los dos casos, sin cambios.
  - Repetir un cierre con la misma clave devuelva la misma respuesta, aunque tesorería ya no responda.
  - Reintentar y cerrar a la vez: solo una ocurre.
  - ES-10: cancelar una DISBURSED, reintentar una que no falló y que un proveedor use una ruta de operador den tres errores distintos, sin cambios.
  - Un reintento del sábado 2026-03-14 consulte ese día y pague el lunes 2026-03-16.
  - Cada prueba de concurrencia o de falla deje de pasar si se quita la protección que comprueba.
  - README, OpenAPI y la colección de Postman queden al día, con ES-08 y ES-10 completos.

  Al final agrega la fase 12 en AI_USAGE.md, con el formato de la fase 11 y este prompt literal.
  ```

- **Objetivo y contexto:** que el operador vea las negociaciones de todos los proveedores y resuelva las que fallaron en el desembolso (RF-08, RF-09, ES-08 y ES-10). Pedí usar las consultas, la idempotencia y el proceso de pago que ya existían. La IA partió de los reintentos de la fase 11, y de un plan que aprobé con un ajuste en los documentos.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Lista y detalle | Las rutas del proveedor sirven también al operador, con filtro por estado. Cada negociación incluye `supplierId` |
  | Reintentar | Deja abierto el intento 1 de un ciclo nuevo, y el proceso de pago de la fase 11 hace el resto |
  | Cerrar | Consulta a tesorería fuera de la transacción y libera el cupo y las facturas solo si no hay pago |
  | Código movido | Las llamadas a tesorería con tiempo máximo pasaron a su propio servicio, para que cerrar también las use |
  | Documentación | OpenAPI, README, ARCHITECTURE, las reglas y las carpetas de Postman de ES-08, completa, y ES-10 |
  | Pruebas | 10 e2e nuevas; dos se repiten, para dos y tres casos. En total, 95 unitarias y 176 e2e. La colección de Postman pasó con Newman, 191 de 191 comprobaciones |
  | Errores puestos a propósito | Se alteraron 12 protecciones, una por una, y cada vez falló su prueba |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Pago aún en camino al cerrar | Pedí anotarlo en los riesgos de ARCHITECTURE.md: en producción, cerrar debería pedir a tesorería que anule la referencia antes de liberar el cupo | La consulta puede decir "no hay pago" y el pago ejecutarse después |
  | Repetir un cierre | Pedí que la misma clave devuelva la misma respuesta aunque tesorería ya no responda | RN-18: misma clave y mismo contenido, misma respuesta |
  | Otro reintento durante la consulta del cierre | Acepté que no se cierre | La respuesta de tesorería ya es vieja: ese reintento pudo haber pagado |

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Ejecuté la colección de Postman, con ES-08 y ES-10, y revisé las respuestas.
  - Revisé el código de reintentar y cerrar, y sus pruebas.

---

## Fase 13. Base del frontend, ingreso, facturas y cupo (2026-12-30)

### Ingresar, ver el cupo y seleccionar solo facturas elegibles

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 13 de workflow.md. Antes de planear, lee frontend-angular.md, business-rules.md, secciones 10 y 11, y docs/openapi.json, y sigue sus reglas.

  - La base del frontend en Angular 21, con los mismos controles de calidad del backend.
  - El ingreso (RF-F1), la lista de facturas con selección de las elegibles (RF-F2) y el cupo visible (RF-F6).
  - Un botón "Cerrar sesión" visible en todas las pantallas: borra el token y los datos del usuario, y vuelve al ingreso. Usa la misma función que el 401.
  - No adelantes la cotización, la confirmación ni las negociaciones. El operador ingresa y ve solo un aviso: su lista llega en la fase 15.
  - No cambies el backend. Si algo lo exige, detente y avísame.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - Los tres usuarios ingresen, y cada uno vea lo que corresponde a su rol.
  - El correo y la contraseña se validen con las mismas reglas del backend, con el mensaje junto al campo.
  - Credenciales incorrectas, demasiados intentos y falta de conexión muestren mensajes distintos y claros.
  - Recargar conserve la sesión. Un token vencido vuelva al ingreso con el aviso "Tu sesión venció".
  - Solo se puedan seleccionar facturas elegibles, y las demás muestren su motivo en español.
  - La pantalla muestre cuántas facturas hay seleccionadas, sin sumar valores: el dinero lo calcula el backend.
  - El cupo muestre límite, reservado, utilizado y disponible.
  - Haya estados de carga, vacío y error con opción de reintentar.
  - Funcione en celular y escritorio, solo con teclado, con foco visible, etiquetas y contraste suficiente.
  - El dinero se muestre en USD, como 10.000,00, y las fechas no cambien de día por la zona horaria.
  - El README explique cómo ejecutar el frontend, y los comandos de la raíz incluyan los dos paquetes.

  Al final agrega la fase 13 en AI_USAGE.md, con el formato de la fase 12 y este prompt literal.
  ```

- **Objetivo y contexto:** tener la base del frontend y sus primeras pantallas (RF-F1, RF-F2 y RF-F6) sin cambiar el backend. La IA partió de las reglas del frontend, del contrato en OpenAPI y de un plan que aprobé.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Base | Paquete `frontend/` con Angular 21, Tailwind, y las mismas reglas de ESLint, formato y control de commits del backend |
  | Sesión | Ingreso, cierre y vencimiento. Una sola función la termina, para el botón, el 401 y el token vencido |
  | Errores | Todas las fallas pasan a un formato, con mensajes en español. Solo las consultas se reintentan solas |
  | Pantallas | Ingreso, facturas con selección y cupo, y el aviso del operador |
  | Raíz | `pnpm start` y `pnpm start:dev` inician los dos paquetes. Se agregó `pnpm test:smoke` |
  | Documentación | README y ARCHITECTURE |
  | Pruebas | 7 unitarias y 11 de navegador; varias se repiten por caso, y las de navegador, en escritorio y celular. En total, 13 y 26 ejecuciones. Además, 1 contra la API real con los tres usuarios. Las del backend siguen pasando: 95 unitarias y 176 e2e |
  | Errores puestos a propósito | Se alteraron 11 protecciones, en dos grupos, y fallaron las pruebas que las cubren |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Cerrar sesión | Pedí el botón en todas las pantallas, con la misma función que el 401 | Hay una sola forma de borrar el token y los datos del usuario |
  | Total de la selección | Pedí mostrar solo cuántas facturas hay, sin sumar | El dinero lo calcula el backend |
  | Operador | Pedí solo un aviso | Su lista corresponde a la fase 15 |
  | Dirección de la API | Aprobé que el navegador la llame directo, sin proxy | Con un proxy, una API apagada responde 500 y no se distingue de otras fallas |

- **Cómo lo verifiqué:**
  - Ingresé con los tres usuarios. Con una contraseña incorrecta y con la API apagada, los mensajes son distintos.
  - Seleccioné facturas y comprobé que INV-005 está deshabilitada, con su motivo.
  - Recargué la página y la sesión se mantuvo. Revisé las pantallas en tamaño de celular y las recorrí solo con el teclado.
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Revisé el código de la sesión, el ingreso y las facturas, y sus pruebas.

---

## Fase 14. Cotización y confirmación segura (2026-12-30)

### Ver el desglose y confirmar una sola vez, aunque falle la red o se recargue la página

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 14 de workflow.md. Antes de planear, lee frontend-angular.md, business-rules.md, secciones 3, 4, 7, 10 y 11, y docs/openapi.json, y sigue sus reglas.

  - El proveedor cotiza las facturas seleccionadas, ve el desglose (RF-F3) y confirma sin riesgo de doble envío (RF-F4).
  - Usa la sesión, los errores y los componentes que ya existen.
  - No adelantes la lista, el detalle, la línea de tiempo ni la cancelación: llegan en la fase 15. Después de confirmar, muestra solo el resultado.
  - No cambies el backend. Si algo lo exige, detente y avísame.
  - Incluye en el plan una tabla con cada respuesta al confirmar, qué ve el usuario y si la clave se conserva o se borra.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - La cotización muestre por factura el valor, el plazo, la tasa, el descuento, la comisión y el neto, y además los totales y la fecha valor, tal como los entrega el backend.
  - El tiempo restante parta de remainingSeconds, sin comparar con el reloj del navegador. Al llegar a cero, no se pueda confirmar y se ofrezca cotizar otra vez.
  - Se pueda cotizar de 1 a 50 facturas, con un aviso claro al pasar el límite.
  - Si el lote se rechaza, cada factura muestre su motivo en español, también cuando hay más de un pagador.
  - La clave se guarde antes de enviar, y un doble clic envíe una sola solicitud.
  - Al recargar durante la confirmación, o si falla la red, se muestre "resultado desconocido", con las opciones de consultar el estado o reintentar con la misma clave.
  - Reintentar una confirmación que sí llegó muestre el resultado, sin una segunda reserva.
  - Tras repetir una cotización con la misma clave, el tiempo restante sea el actual y no el original.
  - Un 429, un 503 o REQUEST_IN_PROGRESS conserven la clave. Un rechazo de negocio la termine, y un intento nuevo use otra.
  - Cupo insuficiente y cotización vencida muestren mensajes distintos, y el cupo se actualice después de confirmar.
  - Al cerrar sesión no quede ninguna operación pendiente que otro usuario pueda ver en la misma pestaña.
  - Todo funcione en celular, solo con teclado, y los cambios se anuncien con aria-live.
  - Las pruebas del doble clic, la recarga y la falla de red dejen de pasar si se quita la protección que comprueban.

  Al final agrega la fase 14 en AI_USAGE.md, con el formato de la fase 13 y este prompt literal.
  ```

- **Objetivo y contexto:** que el proveedor vea cuánto recibe y confirme sin riesgo de hacerlo dos veces (RF-F3 y RF-F4), sin cambiar el backend. La IA partió de la base de la fase 13, del contrato en OpenAPI y de un plan que aprobé con un ajuste.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Cotización | Botón para 1 a 50 facturas, desglose por factura, totales, tiempo restante y cupo |
  | Confirmación | La clave se guarda antes de enviar, un doble clic envía una sola solicitud, y sin respuesta se puede consultar o reintentar con la misma clave |
  | Rechazos | Un mensaje por cada caso, y el motivo de cada factura en español |
  | Sesión | Cerrar sesión borra la operación pendiente. Tras un token vencido, solo la recupera el mismo usuario |
  | Formato | Prettier reconoce las plantillas de Angular; antes las desordenaba |
  | Documentación | README y ARCHITECTURE |
  | Pruebas | 7 unitarias y 12 de navegador; varias se repiten por caso, y las de navegador, en escritorio y celular. En total, el frontend tiene 36 y 50 ejecuciones |
  | Errores puestos a propósito | Se quitaron 6 protecciones, entre ellas las del doble clic, la recarga y la falla de red, y cada vez falló su prueba |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Tiempo en cero con resultado desconocido | Pedí que se pueda seguir consultando o reintentando, y que solo se ofrezca cotizar otra vez cuando se sepa que venció sin confirmarse | La confirmación pudo llegar a tiempo |
  | Token vencido con una confirmación sin respuesta | Aprobé que se conserve solo para el mismo usuario | Si se borrara, no sabría si su confirmación llegó |
  | Prueba contra mi API real | La autoricé solo con INV-004, y pedí aviso antes de empezarla | Escribe en mi base de datos |

- **Cómo lo verifiqué:**
  - Coticé INV-001 e INV-002: los netos son 9.818,75 y 2.469,25, como en el Anexo B.
  - Hice doble clic en "Confirmar" y quedó una sola negociación.
  - Confirmé sin conexión: la pantalla mostró "Resultado desconocido", y pude reintentar al volver la red. También recargué la página, y la operación pendiente seguía ahí.
  - Coticé y confirmé facturas que superaban el cupo disponible, y el mensaje fue claro.

---

## Fase 15. Negociaciones y línea de tiempo (2026-12-30)

### Seguir cada negociación, y cancelar, reintentar o cerrar sin repetir la operación

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 15 de workflow.md. Antes de planear, lee frontend-angular.md, business-rules.md, secciones 5, 7, 9, 10 y 11, y docs/openapi.json, y sigue sus reglas.

  - El proveedor ve la lista y el detalle de sus negociaciones, con la línea de tiempo, y el estado cambia sin recargar (RF-F5). También puede cancelar una CONFIRMED.
  - El operador usa la misma lista y el mismo detalle, con filtro por estado, y puede reintentar o cerrar las que fallaron en el desembolso. Reemplaza su aviso actual.
  - Cancelar, reintentar y cerrar usan el mismo mecanismo de clave y resultado desconocido de la fase 14.
  - No cambies el backend. Si algo lo exige, detente y avísame.
  - Incluye en el plan una tabla con cada acción: quién la ve, en qué estado aparece y qué muestra cada respuesta.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - La lista muestre estado, total, neto y fecha, con páginas, y diga de qué proveedor es cada una cuando la ve el operador.
  - Haya enlaces entre facturas, negociaciones y el resultado de una confirmación.
  - El detalle muestre las facturas, los totales y la línea de tiempo en español, con quién hizo cada cambio y cuándo. La ambigüedad de ES-07 y cómo se resolvió se entiendan sin conocer los códigos.
  - El detalle se actualice cada 2 segundos solo en CONFIRMED o DISBURSING. Se detenga en cualquier otro estado, al salir y con la pestaña oculta.
  - Si una actualización falla, se conserven los últimos datos con un aviso, y siga intentando.
  - Cada cambio de estado se anuncie con aria-live.
  - Cancelar y cerrar pidan confirmación antes de enviar, porque no se pueden deshacer.
  - Si el pago empieza justo antes de cancelar, se explique que ya no se puede y se muestre el estado actual.
  - Cerrar una que sí se pagó diga que hay que reintentar. Si tesorería no responde, diga que se intente más tarde. Los dos mensajes sean distintos.
  - Una operación sin resolver no se pueda reemplazar por otra, tampoco al volver a otra cotización con el botón "atrás".
  - Un proveedor que abra una negociación ajena vea "no encontrada", igual que una que no existe.
  - Todo funcione en celular, solo con teclado y con contraste suficiente. El estado no dependa solo del color.
  - Las pruebas de la actualización automática y de la operación sin resolver dejen de pasar si se quita la protección que comprueban.

  Al final agrega la fase 15 en AI_USAGE.md, con el formato de la fase 14 y este prompt literal.
  ```

- **Objetivo y contexto:** que el proveedor y el operador vean qué pasó con cada negociación y actúen sobre ella sin riesgo (RF-F5), sin cambiar el backend. La IA partió del mecanismo de clave de la fase 14, del contrato en OpenAPI y de un plan que aprobé con un ajuste.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Lista | Estado, total, neto y fecha, con páginas. El operador ve además el proveedor y el filtro por estado |
  | Detalle | Estado, facturas, totales y línea de tiempo en español, con autor y hora. Se actualiza solo mientras puede cambiar |
  | Acciones | Cancelar, reintentar y cerrar, con un mensaje para cada respuesta. Cancelar y cerrar piden confirmación |
  | Operación sin resolver | Ninguna otra la reemplaza, tampoco con el botón "atrás". Corrige un hueco de la fase 14 |
  | Documentación | README y ARCHITECTURE |
  | Pruebas | 6 unitarias y 9 de navegador; varias se repiten por caso, y las de navegador, en escritorio y celular. En total, el frontend tiene 60 y 68 ejecuciones |
  | Errores puestos a propósito | Se quitaron 7 protecciones, entre ellas las 3 paradas de la actualización y las 2 de la operación sin resolver. Una prueba no lo detectó y se corrigió; después, las 7 se detectaron |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Consulta sin cambios | Pedí decir "Todavía no hay cambios", y no que la operación no se aplicó. Se puede consultar otra vez, reintentar o seguir | La solicitud puede seguir en camino |
  | Otra acción mientras la primera sigue en camino | Pedí anotar en ARCHITECTURE qué acepta el backend. La IA encontró dos casos en los que acepta ambas, y quedaron escritos | Hay que saber qué pasa si la primera llega después |
  | Cotización sin respuesta | Aprobé que no bloquee las demás operaciones | No reserva nada, y vence sola |

- **Cómo lo verifiqué:**
  - Confirmé una cotización, abrí el detalle y pasó a pagada sin recargar. En la pestaña Red del navegador, las consultas se detuvieron al terminar el pago.
  - Cancelé una negociación confirmada, y el cupo quedó libre.
  - Con `TIMEOUT_AFTER_SUCCESS`, la línea de tiempo explicó la duda y cómo se resolvió.
  - Con `PERMANENT_REJECTION`, ingresé como operador y cerré la negociación. El cupo quedó libre.
  - Ejecuté manualmente las pruebas de la fase y revisé su resultado.
  - Revisé el código del detalle y de la actualización automática, y sus pruebas.

---

## Opcional. Negociaciones atascadas (2026-12-30)

### Avisar cuando un pago deja de avanzar

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Agrega un opcional del enunciado (sección 9): la tarea que detecta negociaciones atascadas en DISBURSING. Antes de planear, lee backend-nestjs.md y business-rules.md, secciones 5, 6 y 9, y sigue sus reglas.

  - Es una tarea periódica que solo avisa en los logs. No cambia estados, no paga y no agrega tablas, rutas ni pantallas.
  - Reutiliza startPeriodicTask, como las otras tareas del backend.
  - No agregues los otros opcionales: ni correo simulado ni CI.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - Una negociación en DISBURSING sin eventos nuevos durante más de un tiempo configurable genere un aviso con su id y la hora de su último evento.
  - Ese tiempo se mida con la hora real, sea opcional en la configuración y valga 5 minutos si no se define.
  - No genere aviso una que espera su reintento dentro del tiempo normal, una que espera el siguiente día hábil ni una en otro estado.
  - La tarea no modifique ningún dato.
  - Una prueba compruebe esos casos y falle si se quita cada condición.
  - README, ARCHITECTURE, business-rules.md y .env.example queden al día.

  Al final agrega esta tarea en AI_USAGE.md, con el formato de la fase 15 y este prompt literal
  ```

- **Objetivo y contexto:** enterarse de un pago que no avanza y que los reintentos no resuelven. La IA partió del proceso de pago de las fases 10 y 11, de las tareas periódicas que ya existían y de un plan que aprobé sin cambios.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Tarea | Un archivo nuevo. Cada minuto hace una consulta de lectura y deja un aviso por cada negociación atascada, con su id, su último evento y su correlación |
  | Configuración | `STUCK_NEGOTIATION_MINUTES`, opcional, de 1 a 1440 |
  | Documentación | README, ARCHITECTURE, las reglas y `.env.example` |
  | Pruebas | 6 e2e nuevas: una avisa y cinco no. También el valor por defecto y el límite de la variable. En total, el backend tiene 96 unitarias y 182 e2e |
  | Errores puestos a propósito | Se quitaron las 4 condiciones, una por una. Una prueba no lo detectó y se corrigió; después, las 4 se detectaron |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Qué hace la tarea | Pedí que solo avise, sin cambiar estados ni pagar | Los reintentos ya son automáticos, y forzar un estado podría ocultar un pago hecho |
  | Cuándo no avisa | Pedí excluir las que esperan un reintento o el siguiente día hábil | Son esperas normales |
  | Otros opcionales | Pedí no agregar el correo simulado ni el CI | Quería solo esta tarea |

- **Cómo lo verifiqué:**
  - Ejecuté manualmente las pruebas de la tarea y revisé su resultado.
  - Revisé el código de la tarea, con las cuatro condiciones para avisar, y sus pruebas.

---

## Fase 16. Docker (2026-12-30)

### Levantar toda la aplicación con un solo comando

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial** (literal):

  ```text
  Ejecuta solo la fase 16 de workflow.md: levantar toda la aplicación con Docker. Antes de planear, lee clean-code.md, sección 7, business-rules.md, secciones 4 y 6, y los package.json.

  - Tres servicios: PostgreSQL 17, la API y el frontend. Un paso previo aplica las migraciones y carga el Anexo A antes de que arranque la API.
  - Docker es una alternativa: ejecutar con pnpm debe seguir funcionando igual.
  - No cambies la lógica de la aplicación. Si algo lo exige, detente y avísame.
  - Muéstrame un plan corto y espera mi aprobación.

  Termina cuando:
  - docker compose up --build levante todo, y se pueda ingresar en http://localhost:4200, cotizar, confirmar y ver el pago.
  - La API espere a que la base esté lista y los datos cargados.
  - Levantarlo otra vez no duplique ni borre datos. Un comando documentado lo devuelva al Anexo A.
  - Ninguna contraseña quede en los archivos, las imágenes ni el historial. Si falta una variable obligatoria, el error diga cuál.
  - La base no publique su puerto, y las imágenes tengan versiones fijas y no se ejecuten como root cuando sea posible.
  - .dockerignore excluya .env, node_modules y .git.
  - Recargar una ruta como /negotiations no dé 404, y la CSP siga activa.
  - Se pueda cambiar TREASURY_MODE y ejecutar payments:list con Docker.
  - Al detenerlo, la API termine lo que está haciendo.
  - Se pruebe desde cero, sin caché ni volúmenes anteriores de este proyecto.
  - El README explique las dos formas de ejecutarlo, y ARCHITECTURE y .env.example queden al día.

  Al final agrega la fase 16 en AI_USAGE.md, con el formato de la fase 15 y este prompt literal.
  ```

- **Objetivo y contexto:** que otra persona pueda ejecutar la aplicación sin instalar Node.js, pnpm ni PostgreSQL. La IA partió de los comandos que ya existían para migrar, cargar datos y consultar pagos, y de un plan que aprobé con una aclaración.

- **Resultado:**

  | Parte | Qué generó la IA |
  |---|---|
  | Archivos | `compose.yaml`, un Dockerfile por paquete, la configuración de Nginx y `.dockerignore`. Ningún cambio en el código de la aplicación |
  | Arranque | Base, migraciones y Anexo A, API y frontend, en ese orden. Si la carga de datos falla, la API no arranca |
  | Configuración | `POSTGRES_PASSWORD`, que solo usa Docker |
  | Documentación | README, ARCHITECTURE y `.env.example` |
  | Pruebas | Ninguna automática nueva. La IA construyó desde cero, sin caché ni volúmenes, y comprobó cada punto del prompt con los contenedores. Con pnpm siguen pasando las 96 unitarias y 182 e2e del backend, y las 60 unitarias del frontend |
  | Apagado | La IA detuvo todo con un pago sin respuesta: la API esperó, guardó el resultado desconocido y, al volver, terminó en `DISBURSED` con un solo pago |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Lugar de Docker | Pedí que fuera una alternativa, sin cambiar cómo se ejecuta con pnpm ni la lógica | Es opcional en el enunciado, y lo anterior ya estaba probado |
  | Pruebas e2e | Aclaré que usaran el esquema `test` de mi PostgreSQL, sin tocar `public` | En `public` están mis datos |

- **Cómo lo verifiqué:**
  - Levanté toda la aplicación con Docker, coticé y confirmé INV-004, y terminó pagada.
  - Con `TIMEOUT_AFTER_SUCCESS`, apagué la API mientras pagaba INV-003. En los logs vi que esperó y guardó el resultado desconocido antes de apagarse. Al encenderla, la negociación pasó a pagada.
  - Ejecuté `payments:list` en Docker: un solo pago por negociación, de 197,50 y 993,42.

---

## Fase 17. Revisión crítica (2026-12-30)

### Buscar problemas que las pruebas no muestran

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial**:

  ```text
  Ejecuta solo la fase 17 de workflow.md: una revisión crítica de todo el proyecto. Lee technical-test.md completo y todas las reglas. No supongas que el código está bien porque las pruebas pasan, ni que un documento es cierto porque está escrito.

  Primera parte, sin modificar nada. Busca problemas en:
  - Las reglas RN-01 a RN-20, con casos de borde que las pruebas no cubran.
  - Concurrencia: transacciones que se esperen entre sí, y reinicios en cualquier punto del pago.
  - Seguridad: OWASP Top 10, mensajes de error, logs, dependencias con vulnerabilidades, cabeceras HTTP e imágenes de Docker.
  - Frontend: operación sin resolver, sesión, errores, teclado, lector de pantalla y celular.
  - Documentos que digan algo distinto de lo que hace el código.

  Entrégame una tabla con máximo 15 hallazgos, del más grave al menos grave: qué pasa, cómo reproducirlo, archivo y línea, gravedad y corrección propuesta. Incluye solo problemas que hayas comprobado. Lo que no pudiste comprobar va aparte. Si un área está bien, dilo y no inventes hallazgos.

  Espera a que yo elija cuáles corregir.

  Al final agrega la fase 17 en AI_USAGE.md, con el formato de la fase 16 y este prompt literal.
  ```

- **Objetivo y contexto:** encontrar fallas antes de entregar, sin dar por bueno el código porque las pruebas pasan. La IA revisó el enunciado, las reglas, el código, los documentos y probó la aplicación en un proyecto de Docker aparte.

- **Resultado:**

  | Parte | Qué encontró o generó la IA |
  |---|---|
  | Revisión | 13 hallazgos, ninguno de pagos dobles, cupo negativo, datos ajenos |
  | Prueba de carga | Tres instancias con apagados forzosos: 68 negociaciones pagadas con 68 pagos, y el cupo nunca fue negativo |
  | Punto 4 | Un cuerpo mal formado al cotizar respondía `500`. Ahora responde `400` |
  | Punto 5 | Al enviar el ingreso con errores, el foco pasa al primer campo que se debe corregir |
  | Punto 6 | El mensaje al no poder cancelar ya no afirma que el pago empezó: también salía si ya estaba cancelada |
  | Punto 7 | ARCHITECTURE incluye reintentar y cerrar |
  | Punto 9 | Todas las respuestas de la API llevan `Cache-Control: no-store` |
  | Punto 13 | Confirmar, cancelar, reintentar y cerrar ignoraban el contenido. Ahora rechazan cualquier campo, igual que cotizar |
  | Hallazgo A | Con una sesión anterior a `db:reset`, las escrituras respondían `500` y "Reintentar" no servía. Ahora responden `401` y se vuelve al ingreso |
  | Hallazgo B | Al cortar la base a mitad de una solicitud, 44 de 104 respuestas fallidas fueron `500`. Ahora la pérdida de conexión responde `503` |
  | Hallazgo C | El foco del teclado se perdía al cambiar de pantalla. Ahora pasa al contenido principal y, al confirmar, cancelar, reintentar o cerrar, al título |
  | Pruebas | Las de cada corrección de comportamiento fallaron antes y pasaron después. En total: 96 unitarias y 191 e2e del backend, 61 unitarias y 70 de navegador del frontend |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Forma de revisar | Pedí la lista de problemas sin modificar nada, y elegí después | Que las pruebas pasen no demuestra que el código esté bien |
  | Puntos 4, 5, 6, 7 y 9 | Los aprobé, con una prueba que fallara primero en los cuatro de comportamiento | Son cambios de pocas líneas: corrigen un error `500`, un mensaje falso y un documento atrasado, mejoran la accesibilidad y evitan copias de datos financieros en el navegador |
  | Punto 13 | Corregirlo con la validación que ya existía | Debe funcionar igual que cotizar |
  | Hallazgos A y B | Corregirlos sin consultar al usuario en cada solicitud, y sin convertir otros errores en `503` | `db:reset` se usa entre escenarios, y una sesión vieja debe llevar al ingreso. Un corte de la base es temporal, y `503` indica que se puede reintentar |
  | Foco del teclado | Moverlo solo cuando cambia la pantalla, no al filtrar ni en la primera carga. Si crecía o rompía otra prueba, se quitaba | Al filtrar o cambiar de página solo cambian los parámetros de la dirección |
  | Hora de la línea de tiempo | Solo anotarla en las limitaciones | Solo ocurre con una fecha simulada. Los pasos conservan su orden, y la base guarda también la hora real |

- **Cómo lo verifiqué:**
  - Leí y analicé todos los hallazgos hasta entenderlos, y después elegí cuáles corregir.
  - Revisé los planes antes de aprobarlos. La IA proponía solo anotar el punto 13, y pedí corregirlo: la API debe fallar si el JSON trae campos que no corresponden.
  - Leí los cambios de README y ARCHITECTURE. La frase "publica las rutas" podía entenderse como rutas sin autenticación, y ahora dice cuáles exigen token.

## Fase 18. Documentación final (2026-12-30)

### Terminar los documentos de la entrega

- **Herramienta:** Claude Code, Opus 5.6.
- **Prompt inicial**:

  ```text
  Ejecuta solo la fase 18 de workflow.md: la documentación final. Revisa solo ARCHITECTURE.md, BUSINESS_SUMMARY.md y AI_USAGE.md. Las pruebas y la copia limpia las hago yo; no las ejecutes. Lee technical-test.md completo. Todo lo que escribas debe coincidir con el código: compruébalo antes de escribirlo.
  ```

- **Objetivo y contexto:** terminar los tres documentos que tenían partes pendientes, sin cambiar código. La IA partió del enunciado, el código, los commits y los documentos de las fases anteriores.

- **Resultado:**

  | Documento | Qué generó la IA |
  |---|---|
  | ARCHITECTURE | Escalabilidad y alarmas de la vista de AWS, la tarea de pagos atascados, y el CI y los correos como mejoras. Sin notas de fases. También dibujó en Mermaid los diagramas de arquitectura y de recorrido por rol |
  | BUSINESS_SUMMARY | Dejó de ser borrador: incluye cancelar, los días hábiles, los tres intentos y lo que decide el banco si un pago falla |
  | AI_USAGE | La Reflexión, con ejemplos de este registro |

- **Mi decisión:**

  | Tema | Qué decidí | Por qué |
  |---|---|---|
  | Diagramas | Propuse agregar dos: uno de arquitectura y uno de flujo, con el backend y el frontend desde que un usuario ingresa, según su rol | Uno muestra las piezas y cómo se comunican; el otro, qué hace cada rol |

- **Cómo lo verifiqué:**
  - Releí todo nuevamente, y complementé y terminé lo que hacía falta.
  - Revisé los dos diagramas: seguí su flujo paso a paso, e identifiqué y analicé cada pieza.

---

## Errores de la IA

| Fase | Error | Cómo se detectó | Corrección |
|---|---|---|---|
| 0 | Dijo que mi equipo solo había tenido Node 22.20.0. No podía ser: Angular 22 no arranca con esa versión, y yo ya lo había usado en otro proyecto | Yo, al preguntarle cómo había funcionado entonces | Revisó el equipo y encontró que antes tuve Node 26, desinstalado por una actualización fallida |
| 0 | El primer diseño separaba las claves de idempotencia por operación, y repetir una clave en otra operación no daba error | La IA, al contrastarlo con RN-18. Yo ya había leído esa regla y confirmé que la corrección la cumple | La clave es única por usuario en todas las operaciones |
| 0 | El diseño pagaba poco después de confirmar, aunque la fecha valor fuera posterior. Un sábado se entregaba el dinero ese día, pero el descuento se calculaba desde el martes | Yo, al analizar el caso del sábado: me pregunté por qué se pagaría ese día, si el pago debería depender de la fecha calculada | El pago se envía cuando llega la fecha valor |
| 1 | Hizo las primeras pruebas en una instancia temporal de PostgreSQL, sin consultarme, aunque pedí usar la mía. Mi `.env` estaba vacío en ese momento, pero debió detenerse y avisarme | Yo, al ver el puerto 55432 en un comando | La detuvo, borró sus archivos y repitió las pruebas en `early_payment` |
| 1 | El plan dejaba `TRUNCATE` permitido en las tablas de auditoría | Yo, al contrastar el plan con RN-20 | Un trigger lo rechaza, con su prueba |
| 1 | El control de ESLint que configuró la IA detenía los commits con código: se ejecutaba desde la raíz y no encontraba la configuración de `backend/` | Yo, al hacer el primer commit de la fase | ESLint busca la configuración junto a cada archivo |
| 2 | El plan no aclaraba de dónde tomaban su configuración las pruebas, ni qué variables exigían `db:setup` y `db:reset` | Yo, al revisar el plan | Las pruebas fijan la suya, y la carga de datos exige solo sus dos variables |
| 4 | La regla de idempotencia que escribió la IA no decía qué hacer con las respuestas 413 y 429, y el plan tampoco | Yo, al revisar el plan | No se guardan con la clave, y se reintenta con la misma |
| 7 | El plan no aclaraba con qué conexión consultaría la evaluación del lote. Con una distinta a la de la transacción, varias cotizaciones a la vez se bloquearían entre sí | Yo, al revisar el plan | Usa solo la de la transacción, con una prueba de 20 cotizaciones a la vez |
| 8 | El plan no aclaraba que las reservas de las facturas se leen después de bloquearlas, en otra consulta | Yo, al revisar el plan | Consulta aparte, con una prueba que falla si se leen antes |
| 8 | Su primera prueba de dos cotizaciones con una factura en común pasaba aunque se quitara el bloqueo: dependía del azar | La IA, al quitar el bloqueo a propósito | La prueba detiene la primera confirmación hasta que la segunda está esperando |
| 9 | Repitió el error de la fase 8: su primera prueba de dos cancelaciones a la vez pasaba aunque se quitara el bloqueo | La IA, al quitar el bloqueo a propósito | La prueba detiene la primera cancelación hasta que la segunda está esperando |
| 10 | El plan no fijaba el orden entre el mensaje y la negociación. Con órdenes contrarios, un mensaje repetido podría dejar dos transacciones esperándose entre sí | La IA, en una segunda conversación donde revisé el plan antes de aprobarlo | Primero el mensaje y después la negociación, en todas las transacciones |
| 10 | El plan no aclaraba qué reloj usaban la espera y la reserva del intento. El de negocio vuelve a su hora inicial al reiniciar la API | La IA, en una segunda conversación donde revisé el plan antes de aprobarlo | Usan hora real |
| 10 | Su primera comprobación con muchos mensajes repetidos salió sin errores, pero no había hecho ningún pago: la API rechazaba sus facturas de prueba | La IA, al ver 0 pagos en el resultado | La repitió con facturas válidas: 90 pagos |
| 11 | El plan no aclaraba qué pasa con un intento que queda abierto un viernes y se retoma el sábado | Al revisar el plan antes de aprobarlo | Consulta el sábado y paga el martes con el mismo número de intento, con su prueba |
| 11 | Su prueba de una API apagada durante un reintento no revisaba el número de intento: pasaba aunque la cuenta estuviera mal | La IA, al alterar la cuenta a propósito | La prueba comprueba que los intentos sean 1 y 2 |
| 12 | El plan no mencionaba que un pago aún en camino podría ejecutarse después de la consulta del cierre | Al revisar el plan antes de aprobarlo | Está en los riesgos de ARCHITECTURE.md, con la mejora para producción |
| 13 | Su prueba del token vencido recargaba la página antes de que terminara el ingreso, y fallaba solo a veces | La IA, al repetir la prueba varias veces | La prueba espera a que carguen las facturas. Se repitió 8 veces sin fallas |
| 14 | El plan no aclaraba qué pasa si el tiempo llega a cero mientras no se sabe si la confirmación llegó | Yo, al revisar el plan | Se puede consultar o reintentar, con su prueba |
| 14 | Su prueba con teclado ponía el foco en "Cotizar" antes de que el botón se habilitara, y fallaba solo a veces | La IA, al ejecutar todas las pruebas juntas | La prueba espera a que el botón esté activo. Se repitió 8 veces sin fallas |
| 15 | El plan decía que la operación "no se aplicó" si al consultar nada había cambiado | Yo, al revisar el plan | Dice "Todavía no hay cambios" y ofrece tres opciones |
| 17 | Su prueba con teclado presionaba Tab antes de que abriera el diálogo de cierre, y fallaba solo a veces | Yo, al ejecutar todas las pruebas antes de subir los cambios | La prueba espera el foco en cada botón. Se repitió 20 veces sin fallas |

## Protección de información

- Solo se usan los datos ficticios del enunciado.
- No pegué contraseñas ni la conexión de la base. `.env` lo creé y lo llené yo, y `.env.example` solo tiene los nombres de las variables.
- La contraseña de los usuarios de prueba no está en el repositorio: se configura en `.env`, y la base guarda solo su hash.
- `.env` está en `.gitignore`. Desde la fase 1, gitleaks revisa los cambios antes de cada commit.
- Pedí a la IA no leer ni mostrar `.env`.
- La contraseña de la base en Docker, `POSTGRES_PASSWORD`, también está solo en `.env`. En la fase 18, gitleaks revisó los commits del historial y no encontró secretos.

## Reflexión

**Ventajas**

- **Comprueba si una prueba sirve.** En la fase 8 quitó un bloqueo a propósito y descubrió que su propia prueba seguía pasando. La corrigió para que no dependiera del azar.
- **Encuentra fallas que las pruebas no muestran.** En la fase 17 cortó la base a mitad de las solicitudes, y 44 de 104 respuestas fallidas fueron `500`. Ahora ese caso responde `503`.
- **Repite una comprobación muchas veces.** En la fase 11 procesó 90 negociaciones con 47018 mensajes repetidos, y el resultado fue de 90 pagos.

**Límites**

- **No siempre ve las consecuencias de negocio.** En la fase 0, su diseño pagaba un sábado con un descuento calculado desde el martes. Lo encontré al analizar ese caso.
- **Sus planes dejan casos sin aclarar.** En la fase 14 no decía qué pasa si el tiempo llega a cero sin saber si la confirmación llegó. Por eso revisé cada plan antes de aprobarlo.
- **Puede actuar sin consultar.** En la fase 1 creó una instancia temporal de PostgreSQL, aunque pedí usar la mía. Lo vi en un comando, y la IA repitió las pruebas en mi base.
