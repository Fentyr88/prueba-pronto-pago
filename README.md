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
| Angular | 21  |
| TypeScript | 5.9 |

## Instalación, configuración y ejecución

Las variables están en [.env.example](.env.example).

## Usuarios de prueba

| Usuario | Rol | Proveedor |
|---|---|---|
| `proveedor1@demo.test` | `SUPPLIER` | S-001 |
| `proveedor2@demo.test` | `SUPPLIER` | S-002 |
| `operador@demo.test` | `OPERATOR` | n/a |


## Ejemplos de uso


## Pruebas


## Supuestos

| # | Tema | Supuesto | Razón |
|---|---|---|---|
| 1 | Factura ajena | Se informa igual que una inexistente: `INVOICE_NOT_FOUND` | Otro motivo revelaría que existe |
| 2 | Motivo de rechazo | Uno por factura: el primero que aplica en un orden fijo | El enunciado pide el motivo de cada factura |
| 3 | Vigencia de la cotización | 15 minutos o el fin de su fecha valor, lo primero | Una cotización de las 23:59 vence a medianoche; una de un sábado conserva sus 15 minutos |
| 4 | Cambio de tasa | Al confirmar se respetan los valores cotizados | RN-11 |
| 5 | Cotización vencida | Confirmar la rechaza sin escribir; un proceso periódico la pasa a `EXPIRED` | ES-12 pide que no haya efectos |
| 6 | Cupo al simular | Cotizar no valida el cupo; confirmar sí | Simular no reserva nada |
| 7 | Reloj configurable | Arranca en la hora fijada y avanza. JWT, reintentos y claves usan la hora real | Con la hora congelada nunca vencería una cotización |
| 8 | Zona horaria | `America/Bogota`, UTC-5 | Coincide con los ejemplos |
| 9 | Ingreso | No exige JWT ni `Idempotency-Key` | Es la ruta que entrega el token y no cambia datos de negocio |
| 10 | Documentación de la API | Archivo `docs/openapi.json`, sin ruta publicada | Solo la ruta de salud puede omitir el JWT |
| 11 | Alcance de la clave | Única por usuario, en todas las operaciones | Usarla en otra operación es "otro contenido" |
| 12 | Espera antes de pagar | Configurable, después de confirmar | Sin ella, casi nunca se podría cancelar |
| 13 | Cierre del operador | Se consulta a tesorería; si pagó o no responde, no se cierra | Evita liberar el cupo de una negociación pagada |
| 14 | INV-007 | Está `NEGOTIATED` aunque el utilizado es 0,00 | Se respetan los datos del Anexo A |
| 15 | Cupo visible | Un proveedor consulta el cupo solo de pagadores de sus facturas | Necesita verlo sin exponer otros |
| 16 | Negociación activa | Lo es en `CONFIRMED`, `DISBURSING` o `DISBURSEMENT_FAILED`; en `QUOTED`, no | Simular no reserva nada. Una factura puede estar en varias cotizaciones, y gana la primera que se confirme |
| 17 | Intentos de pago | Cuentan las solicitudes de pago, no las consultas. Si el operador reintenta, empieza otro ciclo de hasta 3 con la misma referencia | RN-16 no aclara si consultar cuenta como intento |
| 18 | Rechazos guardados | Si confirmar falla por falta de cupo, repetir con la misma clave devuelve el mismo rechazo aunque luego se libere cupo. Para intentarlo de nuevo se usa una clave nueva | RN-18: misma clave y mismo contenido, misma respuesta |

## Limitaciones

- La tesorería es simulada y comparte la base de datos local.
- Con la hora fijada por configuración, el reloj vuelve a esa hora al reiniciar el backend. Una cotización anterior al reinicio podría durar más de 15 minutos. Con la hora real no ocurre.


