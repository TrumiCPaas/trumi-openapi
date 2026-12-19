# Trumi · API de códigos de un solo uso

Contrato OpenAPI 3.0.3 para integrar códigos de un solo uso (OTP) desde un servidor. Los canales son email, SMS y WhatsApp, según la configuración de tu cuenta.

**Versión candidata 0.1.0-rc.4.** Podés importar [YAML](trumi-otp.yaml) o [JSON](trumi-otp.json) en un cliente compatible. Ambos describen la misma API. Las versiones publicadas estarán en [Releases](https://github.com/TrumiCPaas/trumi-openapi/releases).

## Recorrido de verificación

Todos los endpoints usan `POST`. Las tres primeras operaciones reciben JSON con `Content-Type: application/json`. Reenviar y cancelar requieren un cuerpo de cero bytes.

| Ruta | Solicitud | Qué comprobar |
| --- | --- | --- |
| `/v1/challenges/send` | Canal, destino y propósito | Un 201 identifica el desafío. Guardá `challengeId`, `expiresAt` y `appliedTtlSec`. La entrega se confirma por separado. |
| `/v1/challenges/verify` | `challengeId` y `code` como texto, incluidos los ceros iniciales | Un 200 puede indicar una verificación anterior sin otra aserción. Un código incorrecto puede consumir un intento. |
| `/v1/challenges/validate-assertion` | `assertionToken` | Exigí `valid: true` y `status: verified`. Contrastá desafío, propósito, empresa y cliente con la sesión de tu servidor antes de conceder acceso. La aserción vence al superar los 300 segundos desde la verificación. |
| `/v1/challenges/{id}/resend` | ID de un desafío pendiente, a pedido de la persona | Respetá la espera. Tras el 200 actualizá el vencimiento. El desafío original determina el modo de prueba. |
| `/v1/challenges/{id}/cancel` | ID de un desafío en estado `PENDING` o `FAILED` | Comprobá el 200 con estado `CANCELLED`. |

## Firma desde tu servidor

El origen `https://api.example.invalid` y los [cinco vectores de firma](vectores.json) sirven para pruebas sin conexión. Los vectores usan una clave ficticia y un reloj fijo. No los envíes a un servicio real.

Para conectarte, configurá el origen autorizado y la firma HMAC en tu servidor. Importar el contrato solo describe las cabeceras. También podés consultar el [SDK de Node.js](https://github.com/TrumiCPaas/trumi-node).

1. Serializá el cuerpo una sola vez en UTF-8. Calculá el SHA-256 de los bytes exactos que enviarás, en hexadecimal minúsculo. Para reenviar o cancelar calculá el hash de cero bytes.
2. Uní cuatro líneas con LF (`\n`) sin salto final. Usá `POST`, la ruta exacta con el ID sustituido y sin el origen, la hora Unix en segundos y el hash del cuerpo, en ese orden.
3. Firmá esas líneas con HMAC-SHA256 y tu clave secreta. Enviá `X-Signature` con el prefijo `sha256=` seguido del resultado en hexadecimal minúsculo. Incluí también `X-API-Key` y `X-Timestamp`. La diferencia admitida de reloj es de 300 segundos.

Para reproducir la primera firma en Node.js, ejecutá este ejemplo desde la raíz del repositorio con un archivo CommonJS. La prueba local compara el resultado sin mostrar secretos ni realizar solicitudes.

```js
const assert = require('node:assert/strict')
const { createHash, createHmac } = require('node:crypto')
const { apiSecret, timestampSec, vectors } = require('./vectores.json')
const { method, path, bodyText, signature } = vectors[0]
const hash = createHash('sha256').update(bodyText, 'utf8').digest('hex')
const input = [method, path, timestampSec, hash].join('\n')
const mac = createHmac('sha256', apiSecret).update(input).digest('hex')
assert.equal('sha256=' + mac, signature)
```

En las pruebas de integración usá credenciales de prueba y `X-Test-Mode: true` para el envío y el reenvío. El modo de prueba omite la entrega. Mantené la clave secreta en el servidor y evitá registrar destinos, códigos, credenciales, firmas o tokens.

## Reintentos de envío y reenvío

Asigná una `Idempotency-Key` distinta a cada acción de la persona. Para repetir esa misma acción conservá la clave, la ruta y los bytes del cuerpo. La reserva se identifica por empresa, operación y clave. En el reenvío también se comprueba el ID del desafío. Sin la cabecera cada solicitud se evalúa por separado.

| Resultado | Cómo proceder |
| --- | --- |
| 202 con `Processing` en texto plano | El resultado es incierto. Conservá la clave y conciliá el estado antes de decidir cómo seguir. Evitá reintentos automáticos. |
| 403 con `SERVICE_NOT_CONTRACTED` | Revisá la habilitación del servicio en tu cuenta. |
| 409 en texto plano | La misma clave se utilizó con otro cuerpo u otro ID de reenvío. Las reservas antiguas de reenvío sin ID asociado también producen 409 mientras existan, incluso con el ID original. Comprobá el resultado antes de iniciar una acción nueva. |
| 409 en JSON | Puede indicar un intento ya registrado (`OTP_ATTEMPT_ALREADY_RECORDED`) o un estado incompatible con la operación (`INVALID_STATUS`). |
| 429 | Respetá `Retry-After` si está presente. Con `X-Idempotency-Cached: true` recibís la respuesta original, incluso si fue un error. Los tiempos pueden estar desactualizados. |
| 503 | `CONTRACT_STATUS_UNAVAILABLE` indica que no se pudo verificar la habilitación. Con `OTP_PUBLISH_UNCONFIRMED` el envío quedó sin confirmar. Verificá el estado antes de repetir. |

## Validación local y CI

Usá Node.js 24 y npm desde la raíz del repositorio.

```sh
npm ci --ignore-scripts
npm run check
```

Para modificar la especificación, editá [el JSON](trumi-otp.json), ejecutá `npm run generate` para regenerar el YAML y repetí `npm run check`.

La CI ejecuta las mismas pruebas en cada pull request hacia `main` y al integrar cambios. Después de instalar las dependencias, las pruebas funcionan sin acceso a la API. Verifican formatos, referencias locales, ejemplos y firmas. Una huella de rutas, seguridad y componentes detecta cambios que requieren revisar la compatibilidad HTTP. Antes de cambiar la referencia en [las pruebas](test/contract.test.mjs), documentá el impacto para las integraciones y revisá la versión del contrato.

## Participar

[Cómo contribuir](CONTRIBUTING.md) · [Reportar una vulnerabilidad en privado](SECURITY.md) · [Licencia MIT](LICENSE)
