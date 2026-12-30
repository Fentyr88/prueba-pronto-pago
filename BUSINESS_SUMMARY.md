# Pronto pago de facturas: resumen para negocio

> **Borrador (fase 0).** Describe lo que hará la solución. Se revisa al final, cuando esté construida y probada.

## Qué problema resuelve

Una empresa entrega sus productos hoy, pero suele cobrar semanas o meses después. Mientras tanto necesita dinero para operar. Esta plataforma le permite cobrar antes las facturas que su cliente ya aprobó.

## Quién gana

| Participante | Beneficio |
|---|---|
| **Proveedor** | Recibe su dinero antes y conoce el costo exacto antes de aceptar |
| **Empresa pagadora** | Apoya a sus proveedores sin adelantar su propio dinero: paga en la fecha acordada |
| **Banco** | Gana el descuento y la comisión, con facturas ya aprobadas y un límite definido |

## Cómo funciona

1. El proveedor ve sus facturas y cuáles puede adelantar. Si una no se puede, se le explica por qué.
2. Elige las que quiere y ve cuánto recibirá, con el descuento y la comisión de cada una.
3. Tiene hasta 15 minutos para aceptar esa oferta.
4. Al aceptar, el sistema aparta el cupo y las facturas.
5. El banco paga y el proveedor sigue el avance en pantalla.

**Ejemplo:** por una factura de 10.000,00 dólares que vence en 45 días, el descuento es 131,25 y la comisión 50,00. El proveedor recibe 9.818,75.

## Qué reglas garantiza

- El valor ofrecido es el valor pagado, aunque las tasas cambien después de cotizar.
- Una factura no se adelanta dos veces.
- El total adelantado nunca supera el límite de la empresa pagadora.
- Cada proveedor ve solo su información.
- Queda un historial de quién hizo qué y cuándo, que no se puede modificar.

## Qué riesgos evita

- **Pagar dos veces.** Si el banco no recibe la confirmación de un pago, primero averigua si se hizo.
- **Prestar más de lo permitido,** aunque muchos proveedores acepten al mismo tiempo.
- **Repetir una operación** por hacer doble clic o por una falla de internet.
- **Perder una negociación** si el sistema se detiene a mitad del proceso.

## Qué límites tiene

- Es una demostración con datos ficticios: no mueve dinero real.
- Trabaja solo en dólares y con una empresa pagadora.
- No incluye el cobro a la empresa pagadora cuando vence la factura.

## Qué falta para operar de verdad

- Conectarse con el sistema de pagos real del banco.
- Verificar la identidad de las personas con un servicio seguro.
- Contratos y firma electrónica.
- Contabilidad, reportes y cobro al vencimiento.
- Revisión legal, de seguridad y de cumplimiento.
