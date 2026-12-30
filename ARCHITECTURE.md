# Arquitectura

> **Estado: fase 16.** Están implementados el modelo de datos, la semilla, la base de la API, el ingreso con roles, el cálculo, las consultas de facturas y cupo, la idempotencia, la cotización, la confirmación, la consulta, la cancelación, el vencimiento, el pago con sus reintentos, la detección de pagos atascados, las acciones del operador, el frontend completo y la ejecución con Docker (sección 1). Lo demás es diseño propuesto; cada fase confirma o corrige su parte.

## 1. Vista local

### Persistencia (implementada)

PostgreSQL 17 con Prisma. Las reglas críticas están en la base, para que se cumplan aunque falle el código o haya varias instancias:

| Garantía | Cómo se protege |
|---|---|
| El cupo nunca es negativo | `CHECK`: reservado y utilizado no son negativos, y su suma no supera el límite |
| Una factura no se reserva dos veces | Índice único parcial sobre las reservas sin liberar |
| Un solo intento de pago abierto por negociación | Índice único parcial sobre los intentos sin resultado |
| Tesorería no repite un pago | Referencia única |
| La auditoría no se edita ni se borra | Triggers que rechazan `UPDATE`, `DELETE` y `TRUNCATE` en `credit_movement` y `negotiation_event` |
| El neto cuadra | `CHECK`: neto = valor − descuento − comisión, y mayor que 0 |

### API (base implementada)

Un monolito modular con NestJS. Por ahora publica las rutas de salud, ingreso, facturas, cupo y negociaciones: cotizar, confirmar, cancelar y consultar.

| Pieza | Qué garantiza |
|---|---|
| Configuración | La API no arranca si falta una variable o es inválida. El error dice cuál, sin mostrar su valor |
| Reloj de negocio | Una sola fuente de la hora de negocio: arranca en la fecha configurada y avanza, o usa la hora real |
| Correlación | Acepta `x-correlation-id` si es válido o genera uno. Sale en la respuesta, en los errores y en los logs JSON |
| Filtro de errores | Es el único que convierte errores en respuestas HTTP. La causa queda en los logs, nunca en la respuesta |
| Ingreso | Contraseñas con `scrypt`, comparadas en tiempo constante. Un correo que no existe y una contraseña incorrecta responden igual, y en ambos casos se calcula un hash para que el tiempo tampoco lo revele |
| Token | JWT HS256 de 30 minutos, con algoritmo, emisor y audiencia fijos. Lleva usuario, rol y proveedor |
| Controles de acceso | Tres, globales y en este orden: token, límite de solicitudes y rol. Una ruta nueva nace cerrada |
| Límite de solicitudes | Por usuario en consultas y escrituras, y por IP en el ingreso. Se cuenta en la memoria de cada instancia |
| Límites de tiempo | Conectar con la base, esperar una conexión libre y la ruta de salud tienen un tiempo máximo |

### Cálculo (implementado)

Funciones puras en `backend/src/pricing/`: reciben la fecha, los festivos y la tabla de tasas, y no consultan la base. La lista de facturas y la cotización usan la misma cuenta.

| Tema | Cómo se resuelve |
|---|---|
| Dinero | Decimal exacto. El descuento y la comisión se redondean una vez por factura, con mitad hacia arriba, y los totales suman esos valores |
| Fechas | El día se toma en Bogotá, sin importar la zona horaria del servidor. El plazo cuenta días calendario |

### Facturas y cupo (implementado)

| Tema | Cómo se resuelve |
|---|---|
| Elegibilidad | Función pura en `backend/src/invoices/` que devuelve el primer motivo que aplica. La cotización usa la misma |
| Datos ajenos | El proveedor sale del token y va dentro de cada consulta. Un pagador ajeno responde el mismo 404 que uno inexistente |
| Disponible | Límite − reservado − utilizado, calculado en el backend con decimal exacto |

### Idempotencia (implementada)

Un módulo para todas las escrituras de negocio. Por ahora lo usan la cotización, la confirmación y la cancelación.

| Tema | Cómo se resuelve |
|---|---|
| Una sola transacción | Guarda la clave, ejecuta la operación y guarda la respuesta. Si algo falla, no queda nada y se reintenta con la misma clave |
| Contenido | SHA-256 de método, ruta y contenido, sin importar el orden de las facturas. Si no coincide, `IDEMPOTENCY_KEY_REUSED` |
| Solicitudes en paralelo | PostgreSQL hace esperar a las repetidas, con un máximo de 2 segundos. Funciona con varias instancias |
| Rechazos de negocio | Se guardan los 409 y 422. Los demás errores no |
| Vigencia | 24 horas en hora real. Cada hora se borran las vencidas |

### Cotización (implementada)

| Tema | Cómo se resuelve |
|---|---|
| Todo o nada | Si una factura falla, se rechaza el lote con un motivo por cada factura con problema y no se guarda la negociación |
| Valores | Se guardan el plazo, la tasa y los montos de cada factura. Confirmar usa esos valores aunque cambie la tasa |
| Vigencia | 15 minutos o el fin de la fecha valor en Bogotá, lo primero. No reserva cupo ni facturas |
| Registro | El evento con usuario, hora y correlación se guarda en la misma transacción |
| Conexiones | Cada cotización hace todas sus consultas con una sola conexión, la de su transacción. Así muchas a la vez no se bloquean entre sí |

### Confirmación (implementada)

Todo ocurre en una transacción, siempre en el mismo orden: clave, negociación, facturas por identificador y cupo. Así una confirmación puede esperar a otra, pero nunca se esperan mutuamente.

| Tema | Cómo se resuelve |
|---|---|
| Cupo | Un solo `UPDATE` que reserva únicamente si alcanza. Si dos compiten, la segunda espera y calcula con el saldo ya actualizado |
| Facturas | Se bloquean y después, en otra consulta, se leen sus reservas. La que esperó ve la reserva de la primera y responde con el motivo de la factura |
| Rechazos | Todos ocurren antes de la primera escritura, así que no dejan cambios a medias |
| Últimas barreras | El `CHECK` del cupo y el índice único de facturas reservadas |
| Registro | El evento y el movimiento de cupo llevan usuario, hora y correlación |

### Consulta, cancelación y vencimiento (implementados)

| Tema | Cómo se resuelve |
|---|---|
| Datos ajenos | El proveedor es parte de la búsqueda. Una negociación ajena y una inexistente dan el mismo 404 |
| Cancelar | Una transacción con el mismo orden de bloqueos de la confirmación. Libera el cupo y las facturas, y registra el evento y el movimiento |
| Dos cancelaciones a la vez | La segunda espera, ve la negociación `CANCELLED` y se rechaza. El cupo se libera una vez |
| Vencimiento | Una tarea pasa a `EXPIRED` hasta 500 cotizaciones por minuto, según el reloj de negocio. Cada una deja su evento, con `SYSTEM` como autor |
| Tarea y confirmación a la vez | La tarea salta las negociaciones bloqueadas. Una confirmación en curso termina, y la tarea ya no la toca |
| Varias instancias | Cada una puede tener su tarea: el mismo salto evita que tomen la misma cotización |

### Pago (implementado)

Primero se anota, después se paga. Si ya hay una anotación, se consulta antes de pagar.

1. **Confirmar** guarda el mensaje de pago en su misma transacción.
2. **Tomar el mensaje:** cada 2 segundos, un proceso dentro de NestJS busca mensajes cuya fecha valor ya llegó. Un pago nuevo solo se toma en día hábil; uno que ya empezó, cualquier día, para consultarlo. En una transacción corta pasa la negociación a `DISBURSING` y guarda el intento, reservado por 30 segundos.
3. **Llamar a tesorería**, sin transacción abierta y con un tiempo máximo. El primer intento paga; si ya hubo alguno, consulta primero.
4. **Guardar el resultado** en otra transacción, que también decide qué sigue. Si se pagó: cupo utilizado, facturas `NEGOTIATED`, negociación `DISBURSED` y mensaje procesado.

Qué se hace con cada respuesta de tesorería:

| Respuesta | Qué se guarda | Qué sigue |
|---|---|---|
| Pagado | Intento `SUCCEEDED` | `DISBURSED` |
| Error temporal | Intento `TRANSIENT_ERROR` y evento | Esperar y consultar |
| Rechazo definitivo | Intento `PERMANENT_REJECTION` y evento | `DISBURSEMENT_FAILED`, sin reintento |
| Sin respuesta, o un error inesperado | Intento `UNKNOWN` y evento | Esperar y consultar |
| Consulta: hay pago | Evento | `DISBURSED`, sin pagar otra vez |
| Consulta: no hay pago | Evento | Pagar en el siguiente intento, o en el mismo si quedó interrumpido. Con 3 intentos usados, `DISBURSEMENT_FAILED` |
| Consulta: sin respuesta | Evento y una consulta fallida más | Esperar y consultar otra vez, sin pagar. A la tercera, o con 3 intentos usados, `DISBURSEMENT_FAILED` |

En `DISBURSEMENT_FAILED` el cupo y las facturas siguen reservados.

Si la API se apaga:

| Momento | Qué queda guardado | Al volver |
|---|---|---|
| Antes de terminar la confirmación | Nada, ni la clave | El cliente repite con la misma clave |
| Confirmada, sin tomar el mensaje | `CONFIRMED` y mensaje pendiente | Se paga normalmente |
| Mientras toma el mensaje | Igual que antes: la transacción se deshace | Se toma otra vez |
| Intento guardado, sin llamar a tesorería | `DISBURSING` e intento abierto | Vence la reserva, consulta, no hay pago y paga con el mismo número de intento |
| Tesorería pagó, sin guardar el resultado | Lo mismo, y el pago en tesorería | Vence la reserva, consulta, lo encuentra y pasa a `DISBURSED` sin pagar |
| Mientras guarda el resultado | Igual que el caso anterior | Igual que el caso anterior |
| Mientras espera para reintentar | Intento cerrado y hora del siguiente paso | Consulta al llegar esa hora, sin perder la cuenta de intentos |
| Durante una consulta | Lo mismo, con el intento reservado | Vence la reserva y consulta otra vez |
| Resultado guardado | `DISBURSED` | Un mensaje repetido no cambia nada |

| Tema | Cómo se resuelve |
|---|---|
| Espera entre intentos | 5, 10 y 20 segundos, configurable. Está en el mensaje, y repetirlo no la acorta |
| Día no hábil | Se consulta una vez y se guarda la fecha del siguiente día hábil, sin gastar un intento |
| Mensaje repetido durante un pago o una consulta | Queda en espera hasta que venza la reserva del intento. No se da por procesado: si el primer proceso cae, ese mensaje retoma el pago |
| Proceso lento | Si su reserva vence y otro toma el pago, la referencia es la misma: tesorería devuelve el pago original. Solo guarda el resultado quien tiene la reserva vigente |
| Cancelar y pagar a la vez | Los dos bloquean la negociación. El segundo ve el estado que dejó el primero |
| Orden de bloqueo | Clave, mensaje, negociación, facturas y cupo, en todas las transacciones |
| Hora | La espera y las reservas usan hora real. La fecha valor y el día hábil usan el reloj de negocio |
| Correlación | El mensaje lleva la de la confirmación, que llega a eventos, movimiento y logs |

### Negociaciones atascadas (implementado)

Un pago interrumpido se retoma solo. Esta tarea es para lo que no se resuelve así: cada minuto busca negociaciones en `DISBURSING` que no avanzan y deja un aviso `negotiation_stuck` en los logs, con su id, la hora de su último evento y su correlación. Solo lee.

| No se avisa si | Cómo se sabe |
|---|---|
| Tuvo un evento en los últimos 5 minutos (`STUCK_NEGOTIATION_MINUTES`) | Hora real de su último evento |
| Espera un reintento, o venció hace menos de ese tiempo | Hora de entrega de su mensaje |
| Espera el siguiente día hábil | Fecha de pago de su mensaje, con el reloj de negocio |

El aviso se repite mientras siga atascada. Al empezar el día hábil puede salir uno de más, si la revisión ocurre en los 2 segundos previos a que el proceso de pagos tome el mensaje.

### Acciones del operador (implementado)

El operador usa las mismas consultas que el proveedor, sin el filtro por proveedor. Las dos acciones solo aplican a `DISBURSEMENT_FAILED`.

**Reintentar** pasa la negociación a `DISBURSING`, guarda el intento 1 del ciclo siguiente y deja el mensaje pendiente. El proceso de pago lo trata como un intento interrumpido: consulta primero, y paga con la misma referencia solo si no hay pago.

**Cerrar** consulta a tesorería sin transacción abierta, y después decide en una transacción:

| Situación | Respuesta |
|---|---|
| No hay pago | `CLOSED`; libera cupo y facturas |
| Hay pago | `PAYMENT_ALREADY_EXECUTED`, sin cambios. Reintentar la lleva a `DISBURSED` |
| Tesorería no responde | `TREASURY_STATUS_UNKNOWN`, sin cambios. No se guarda: se repite con la misma clave |
| Otro operador reintentó durante la consulta | Si sigue en curso, `NEGOTIATION_NOT_CLOSABLE`. Si ya volvió a fallar, `TREASURY_STATUS_UNKNOWN`: la consulta es anterior a ese reintento |

| Tema | Cómo se resuelve |
|---|---|
| Repetir un cierre | Si la clave ya tiene respuesta, se devuelve sin consultar a tesorería |
| Reintentar y cerrar a la vez | Los dos bloquean el mensaje y la negociación. El segundo ve el estado que dejó el primero |
| Correlación | El mensaje toma la del reintento, así los eventos y logs del ciclo nuevo llevan a esa solicitud |

### Frontend (implementado)

Angular 21 con signals. Una pantalla usa un servicio, y el servicio llama a la API; los componentes solo muestran datos. Tiene el ingreso, las facturas con el cupo, la cotización con su confirmación, y la lista y el detalle de negociaciones, que comparten el proveedor y el operador.

| Tema | Cómo se resuelve |
|---|---|
| Sesión | Token, usuario y vencimiento en `sessionStorage`. Una sola función la termina: la usan "Cerrar sesión", el 401 y la revisión de vencimiento al navegar |
| Permisos | Cada pantalla exige un rol, solo por comodidad: quien autoriza es la API |
| Correlación | El navegador genera el identificador de cada solicitud, y los errores de la API lo muestran como referencia |
| Fallas | Todas pasan a un solo formato. Una solicitud espera 10 segundos como máximo. Solo las consultas se reintentan solas |
| Dinero y fechas | Los montos llegan como texto y solo se les da formato. El vencimiento es un día de calendario, sin zona horaria |
| Validación | El correo y la contraseña usan los mismos patrones del backend. Una prueba falla si dejan de ser iguales |
| Inyección de código | La compilación incluye una CSP que solo ejecuta los scripts propios. El servidor de desarrollo de Angular la desactiva, también con `pnpm start` |

**Confirmación sin doble envío.** El navegador ayuda, pero la garantía es de la API: la clave, el estado y el cupo se comprueban en la base.

| Tema | Cómo se resuelve |
|---|---|
| Doble clic | Mientras hay una confirmación en curso, las demás se ignoran |
| Clave | Se guarda en `sessionStorage` antes de enviar. Un reintento usa la misma |
| Respuesta definitiva | Confirmada o rechazada: se borra la clave, y un intento nuevo usa otra |
| Sin respuesta, 500, 503, 429 o en proceso | Se conserva la clave y se ofrece consultar el estado o reintentar |
| Recarga | Encuentra la clave guardada y muestra el resultado como desconocido |
| Tiempo restante | La pantalla siempre consulta la negociación. Repetir una cotización devuelve su respuesta original, con un tiempo que ya no es el actual |
| Cambio de usuario | Cerrar sesión borra la operación. Tras un token vencido, solo la recupera el mismo usuario |

**Estado al día.** El detalle se consulta 2 segundos después de cada respuesta, así que nunca hay dos consultas a la vez. Solo ocurre en `CONFIRMED` y `DISBURSING`; se detiene al salir y con la pestaña oculta, y al volver consulta de inmediato. Si una consulta falla, quedan los últimos datos con un aviso.

**Cancelar, reintentar y cerrar** usan el mismo mecanismo de la confirmación.

| Tema | Cómo se resuelve |
|---|---|
| Una sola operación sin resolver | Todas las pantallas llevan a ella, también con el botón "atrás", y el navegador no guarda otra encima |
| Saber si llegó | Se guarda cuántos eventos tenía la línea de tiempo al enviar. Si hay más, la negociación cambió. El estado no basta: un reintento que llegó y volvió a fallar también termina en `DISBURSEMENT_FAILED` |
| Consulta sin cambios | La solicitud puede seguir en camino. Se puede consultar otra vez, reintentar con la misma clave o seguir |
| Tesorería no responde al cerrar | La API confirma que no cambió nada, así que no bloquea. Otro intento de cierre usa la misma clave |

**Si se elige otra acción y la primera llega después,** decide el backend: cada cambio exige el estado de partida, con la negociación bloqueada. Desde un mismo estado solo acepta una, y la otra se rechaza sin cambiar nada. Hay dos casos en los que acepta ambas, porque las dos son válidas al llegar:

- Confirmaciones de dos cotizaciones distintas, si no comparten facturas y el cupo alcanza.
- Un cierre que llega cuando el reintento elegido después ya volvió a fallar. Antes de cerrar se consulta a tesorería.

En ningún caso hay un pago doble ni un cupo negativo.

### Contenedores (implementado)

Docker es una alternativa a ejecutar con pnpm: usa el mismo código, sin cambios. Son tres servicios y un paso previo que termina solo.

```mermaid
flowchart LR
    navegador[Navegador]
    subgraph docker[Docker Compose]
        frontend[frontend: Nginx con Angular]
        api[api: NestJS y sus tareas]
        setup[setup: migraciones y Anexo A]
        database[(database: PostgreSQL 17)]
    end
    navegador -->|localhost:4200| frontend
    navegador -->|localhost:3000/api| api
    api --> database
    setup --> database
```

| Tema | Cómo se resuelve |
|---|---|
| Orden de arranque | `setup` espera a que la base acepte conexiones; la API, a que `setup` termine bien; el frontend, a que la API responda en `/api/health`. Si `setup` falla, la API no arranca |
| Repetir el arranque | Las migraciones y la semilla son las mismas de `pnpm db:setup`: no duplican ni borran. Los datos viven en un volumen |
| Secretos | Llegan al ejecutar, desde `.env`, y nunca al construir. Si falta uno, Compose dice cuál. Cada servicio recibe solo los que usa |
| Exposición | La base no publica su puerto. La API y el frontend solo atienden desde el mismo equipo |
| Imágenes | Versiones exactas y ningún proceso como root. La de la API no lleva herramientas de desarrollo |
| Rutas y CSP | Nginx entrega `index.html` en las rutas de Angular. La CSP va dentro de ese archivo, así que es la misma que con pnpm |
| Apagado | La API no empieza otra vuelta de pagos. Termina la que está en curso, de hasta 20, y guarda cada resultado, con un máximo de 30 segundos. Si no alcanza, el pago interrumpido se retoma al volver, consultando primero |

## 2. Decisiones

Responden a la sección 7 del enunciado.

| # | Decisión | Elección | Por qué |
|---|---|---|---|
| 1 | Persistencia | PostgreSQL. Transacción, `CHECK` e índice único parcial | El núcleo es transaccional: cupo, facturas, clave y mensaje se guardan juntos o no se guardan |
| 2 | Idempotencia | Clave, hash y respuesta en la misma transacción que el efecto. 24 horas | Si algo falla no queda una clave sin efecto, ni un efecto sin clave |
| 3 | Concurrencia del cupo | `UPDATE` condicional más `CHECK` | No depende de la memoria del proceso: sirve con varias instancias |
| 4 | Pago único | Referencia fija por negociación, única en tesorería. Consultar antes de volver a pagar | No existe una transacción común con un sistema externo |
| 5 | Reinicio a mitad de un desembolso | El intento se guarda antes de llamar. Al vencer su reserva temporal, el mensaje se entrega otra vez y se consulta primero | Ni se pierde ni se paga dos veces |
| 6 | Cambio de tasa | Se usan los valores cotizados | RN-11 |
| 7 | Cambio de día | El día cambia a medianoche de UTC-5. La cotización vence a los 15 minutos o al terminar su fecha valor, lo que ocurra primero: la de las 23:59 de un día hábil vence a las 00:00, y la de un sábado conserva sus 15 minutos. El pago sale al llegar la fecha valor y solo en día hábil, también en los reintentos | Con otra fecha valor cambian el plazo y el descuento, y los montos cotizados ya no corresponderían. Pagar antes de esa fecha daría días sin cobrar |
| 8 | AWS | API en Fargate; pagos y tareas con SQS, Lambda y Scheduler. Ver la sección 4 | Cada servicio cubre una necesidad concreta, y no queda un proceso encendido entre pagos |

### Alternativas descartadas

| Alternativa | Motivo |
|---|---|
| Redis para las claves | No comparte transacción con PostgreSQL |
| RabbitMQ o SQS local | El outbox ya da entrega al menos una vez, sin otro componente |
| Bloqueos en memoria | Fallan con más de una instancia |
| WebSockets | Consultar cada 2 segundos mientras no haya estado final es suficiente |
| Caché de datos | El cupo y los estados deben estar siempre al día, y el volumen no la justifica |
| Cookies `HttpOnly` para el JWT | Protegen mejor ante un XSS, pero exigen protección contra CSRF. Se prefirió un ingreso simple con un token de 30 minutos; en producción se usarían |

## 3. Seguridad, errores y trazabilidad

- **Seguridad:** JWT de corta duración, roles en el backend y propiedad dentro de cada consulta. Un recurso ajeno responde igual que uno inexistente.
- **Detección:** cada 401, 403 y 429 deja un aviso en los logs con su código y su correlación, sin correo ni token.
- **Errores:** un solo formato con código, mensaje, detalle por campo o factura y correlación.
- **Trazabilidad:** el identificador de correlación une la solicitud, los logs, el mensaje y la auditoría. Las tablas de auditoría rechazan cambios y borrados.

## 4. Vista de producción en AWS

```mermaid
flowchart TB
    PR[Proveedor] -->|usa| WEB
    OP[Operador del banco] -->|usa| WEB
    WEB[Angular en el navegador<br/>vistas según el rol]
    COG[Cognito<br/>gestor de identidades]
    CF[Route 53 + CloudFront + WAF]
    S3[S3]
    subgraph VPC[VPC en 2 zonas]
        subgraph PUB[Subred pública]
            ALB[Balanceador ALB]
            NAT[NAT Gateway]
        end
        subgraph APP[Subred privada: aplicación]
            API[ECS Fargate: API]
            LT[Lambda: tareas]
            LP[Lambda: pagos]
        end
        subgraph DAT[Subred privada: datos]
            DB[(RDS PostgreSQL<br/>Multi-AZ)]
        end
    end
    SCH[EventBridge Scheduler]
    SQS[SQS: pagos]
    DLQ[SQS: cola de fallidos]
    SQM[SQS: correos]
    LM[Lambda: correos]
    SES[SES<br/>avisa al proveedor y al operador]
    TS[Tesorería del banco]
    WEB <-->|ingreso y JWT| COG
    WEB <-->|HTTPS| CF
    CF <-->|archivos de Angular| S3
    CF <-->|solicitudes y respuestas| ALB
    ALB <-->|reparte| API
    API <-->|lee y guarda| DB
    SCH -->|cada minuto| LT
    LT <-->|mensajes pendientes| DB
    LT -->|publica| SQS
    LT -->|publica| SQM
    SQS -->|activa| LP
    SQS -->|falla siempre| DLQ
    LP <-->|intentos, estado y cupo| DB
    LP <-->|consulta o paga| NAT
    NAT <-->|TLS, IP fijas| TS
    SQM -->|activa| LM
    LM -->|envía| SES
```

Secrets Manager, IAM y CloudWatch se usan en todos los componentes y no se dibujan para que el diagrama se lea.

La red separa lo público de lo privado. Desde internet solo se llega a CloudFront; el balanceador acepta tráfico de CloudFront, la API solo del balanceador y la base solo de la API y las Lambdas.

### Flujo de un pago

1. La API confirma y guarda estado, cupo y mensaje en una sola transacción. Responde sin esperar el pago.
2. Cada minuto, la Lambda de tareas publica en SQS los mensajes pendientes cuya fecha valor ya llegó.
3. SQS activa la Lambda de pagos. Consulta a tesorería si ya hubo un intento, y paga con la referencia fija solo si es día hábil; si no lo es, el pago queda programado para el siguiente.
4. Si tesorería falla, el siguiente intento se programa en la tabla de mensajes. Si la Lambda cae, SQS entrega el mensaje otra vez. Si falla siempre, pasa a la cola de fallidos y suena una alarma.
5. Al terminar en `DISBURSED` o `DISBURSEMENT_FAILED`, el aviso se guarda junto con el cambio de estado y se publica en la cola de correos. SES avisa al proveedor del pago, y al operador de la falla.

Los correos van en otra cola: si SES falla, el pago no se afecta. El aviso enlaza a la plataforma y no incluye datos bancarios.

SQS puede repetir un mensaje. El pago único depende de lo mismo que en local: estado, consulta previa y referencia única.

### Qué cambia frente a la vista local

La tabla de mensajes se mantiene, porque se guarda junto con la confirmación y SQS no comparte esa transacción. Lo que cambia es quién la revisa: en local, un worker dentro de NestJS; en AWS, Scheduler, SQS y Lambda, sin un proceso encendido entre pagos. Las reglas de negocio son el mismo código.

El ingreso también cambia: en local lo resuelve la API con usuarios de prueba; en AWS, Cognito. La API sigue comprobando el JWT, el rol y a qué proveedor pertenece cada recurso. Los correos son solo de esta vista: en local no se envían.

### Servicios

| Servicio | Para qué |
|---|---|
| CloudFront, WAF y S3 | Publicar Angular y filtrar tráfico abusivo |
| Route 53 y Certificate Manager | Dominio propio y certificado para HTTPS |
| Cognito | Gestor de identidades: usuarios, contraseñas, doble factor y roles; entrega el JWT. Se podría usar otro gestor de identidades |
| ALB | Repartir solicitudes y retirar instancias que no responden a la ruta de salud |
| ECS Fargate | Ejecutar la API, que debe responder siempre, sin administrar servidores |
| EventBridge Scheduler | Activar las tareas: publicar pagos, vencer cotizaciones y borrar claves vencidas |
| SQS y cola de fallidos | Entregar los pagos, repetir si la Lambda cae y apartar los que fallan siempre |
| Lambda | Ejecutar pagos, tareas y correos solo cuando hay trabajo. Con concurrencia limitada, para no agotar las conexiones de la base |
| SES | Enviar los avisos por correo desde un dominio verificado |
| NAT Gateway | Dar salida a la red privada, sin permitir entradas. Uno por zona, con IP fijas que el banco puede autorizar |
| RDS PostgreSQL Multi-AZ | Las mismas garantías que en local, con respaldo y conmutación |
| Secrets Manager | Credenciales fuera del código, con rotación |
| IAM | Un rol por componente con los permisos mínimos. Por ejemplo, solo la Lambda de pagos lee la credencial de tesorería |
| ECR | Guardar las imágenes de Docker de la API y de las Lambdas |
| CloudFormation | Crear y actualizar toda la infraestructura desde archivos versionados |
| CloudWatch y SNS | Logs con correlación, métricas y alarmas; SNS las envía al equipo de soporte |

### Despliegue recomendado

Para desplegar en producción recomiendo este proceso de CI/CD, con GitHub Actions. No forma parte de esta entrega.

**CI (integración continua):** en cada cambio, comprueba el código y genera los artefactos.

| # | Etapa | Con qué | Se detendría si |
|---|---|---|---|
| 1 | Instalar dependencias y compilar | pnpm, NestJS y Angular | El código no compila |
| 2 | Pruebas y cobertura | Jest y Vitest | Falla una prueba o la cobertura baja del mínimo |
| 3 | Análisis estático del código | ESLint y SonarQube | Hay errores, código duplicado o complejidad excesiva |
| 4 | Análisis de seguridad | Snyk y gitleaks | Hay una vulnerabilidad grave o un secreto |
| 5 | Generar los artefactos | Docker y ECR | Falla la construcción |

Los artefactos son las imágenes de la API y de las Lambdas, que se guardan en ECR, y los archivos compilados de Angular. Todos se identifican con el hash del commit.

**CD (entrega continua):** toma esos artefactos y los publica, sin volver a compilar.

| # | Etapa | Con qué | Se detendría si |
|---|---|---|---|
| 6 | Desplegar en el ambiente de pruebas | Migraciones, CloudFormation y Angular en S3 | Falla una migración o no responde la ruta de salud |
| 7 | Probar el ambiente | Pruebas e2e de los flujos principales | Falla un flujo |
| 8 | Aprobar | Una persona | Nadie aprueba |
| 9 | Desplegar en producción | Los mismos artefactos ya probados | No responde la ruta de salud |

- GitHub Actions entraría a AWS con un rol temporal de IAM, sin claves guardadas.
- ECS cambiaría las instancias de a poco y volvería a la versión anterior si la nueva no responde a la ruta de salud.
- Las migraciones deberían ser compatibles con la versión anterior, para poder volver atrás.

### Servicios descartados

| Descartado | Motivo |
|---|---|
| Worker siempre encendido en Fargate | Pasaría casi todo el tiempo sin trabajo: los pagos son pocos y solo salen en día hábil |
| API Gateway | El ALB ya recibe las solicitudes, y la API valida el JWT y los roles |
| Step Functions | Los pasos y reintentos del pago ya se controlan con los estados en la base |
| DynamoDB | Obligaría a rehacer la reserva atómica sin mejorar el caso |
| EKS | Complejidad de operación sin beneficio para una API y tres funciones |



_Pendiente, fase 18: escalabilidad, métricas y alarmas concretas._

## 5. Fallas y respuesta

| Falla | Respuesta de la solución |
|---|---|
| Tesorería paga y la respuesta se pierde | Resultado desconocido; se consulta por referencia antes de reintentar |
| Tesorería no responde ni al consultar | No se paga. Tras 3 consultas, `DISBURSEMENT_FAILED` con el cupo reservado, para que decida el operador |
| El proceso cae durante un pago | El mensaje se entrega otra vez y primero se consulta |
| Un pago deja de avanzar y nadie lo nota | Una tarea avisa en los logs a los 5 minutos. En AWS, ese aviso activaría una alarma de CloudWatch |
| El mensaje llega dos veces | El estado y la referencia única impiden otro pago |
| Dos confirmaciones compiten por el cupo | El `UPDATE` condicional acepta una; la otra recibe `INSUFFICIENT_CREDIT` |
| El cliente reenvía por falla de red | La misma clave devuelve la respuesta guardada |
| No se puede enviar un correo (solo AWS) | Está en otra cola: se reintenta sin afectar el pago |
| La base de datos no responde | `503` con `Retry-After`; no quedan cambios parciales |
| El operador cierra una negociación ya pagada | Se consulta antes de cerrar y se rechaza |

## 6. Riesgos y mejoras para producción

- La garantía de pago único exige que la tesorería real rechace referencias repetidas. Hay que confirmar en el contrato si las rechaza, por cuánto tiempo las recuerda y si "no encontrado" es una respuesta definitiva.
- Un pago enviado y aún en camino podría ejecutarse después de que la consulta del cierre diga "no hay pago". Se habría liberado el cupo de una negociación pagada. En producción, cerrar debería pedir a tesorería que anule la referencia antes de liberar el cupo.
- Falta una conciliación diaria entre los pagos del banco y los registrados aquí. Detectaría cualquier diferencia que escape a los demás controles. En la prueba no se implementa, porque la tesorería es simulada.
- El JWT en `sessionStorage` queda expuesto ante un XSS. En producción se usaría Cognito y cookies `HttpOnly`.
