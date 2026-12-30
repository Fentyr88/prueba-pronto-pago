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

## Errores de la IA

| Fase | Error | Cómo se detectó | Corrección |
|---|---|---|---|
| 0 | Dijo que mi equipo solo había tenido Node 22.20.0. No podía ser: Angular 22 no arranca con esa versión, y yo ya lo había usado en otro proyecto | Yo, al preguntarle cómo había funcionado entonces | Revisó el equipo y encontró que antes tuve Node 26, desinstalado por una actualización fallida |
| 0 | El primer diseño separaba las claves de idempotencia por operación, y repetir una clave en otra operación no daba error | La IA, al contrastarlo con RN-18. Yo ya había leído esa regla y confirmé que la corrección la cumple | La clave es única por usuario en todas las operaciones |
| 0 | El diseño pagaba poco después de confirmar, aunque la fecha valor fuera posterior. Un sábado se entregaba el dinero ese día, pero el descuento se calculaba desde el martes | Yo, al analizar el caso del sábado: me pregunté por qué se pagaría ese día, si el pago debería depender de la fecha calculada | El pago se envía cuando llega la fecha valor |

## Protección de información

- Solo se usan los datos ficticios del enunciado.
- `.env` está en `.gitignore`. La carpeta se revisó con gitleaks, que pasará a ejecutarse antes de cada commit en la fase 1.

## Reflexión

Se completa al final, con ejemplos de este trabajo.
