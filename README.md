# Trumi · API de códigos de un solo uso

Este repositorio alojará la especificación OpenAPI de Trumi para integrar códigos de un solo uso (OTP) desde un servidor.

**En preparación.** La primera versión en YAML y JSON estará disponible en [Releases](https://github.com/TrumiCPaas/trumi-openapi/releases).

## Operaciones previstas

| Operación | Cuándo usarla |
| --- | --- |
| `send` | Iniciar la verificación y solicitar el envío del código. |
| `verify` | Comprobar el código que ingresó la persona. |
| `validate-assertion` | Validar desde el servidor la constancia de una verificación exitosa. |
| `resend` | Solicitar otro código para una verificación en curso. |
| `cancel` | Cancelar una verificación pendiente. |

El contrato describirá las solicitudes, las respuestas y los errores. Para firmar solicitudes desde Node.js, consultá el [SDK de Trumi](https://github.com/TrumiCPaas/trumi-node).

## Participar

[Cómo contribuir](CONTRIBUTING.md) · [Reportar una vulnerabilidad en privado](SECURITY.md)
