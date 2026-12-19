import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import SwaggerParser from '@apidevtools/swagger-parser'
import Ajv from 'ajv'
import addFormats from 'ajv-formats'
import { parse } from 'yaml'

const json = 'application/json'
const text = 'text/plain'
const document = JSON.parse(readFileSync('trumi-otp.json', 'utf8'))
const fixture = JSON.parse(readFileSync('vectores.json', 'utf8'))
const ajv = addFormats(new Ajv({ strictSchema: false }))
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function validate(spec) {
  // Reject external references before handing any document to the resolver.
  JSON.stringify(spec, (key, value) => {
    if (key === '$ref') assert.match(value, /^#\/components\//, 'Referencia externa')
    return value
  })
  return SwaggerParser.validate(structuredClone(spec), {
    resolve: { external: false, file: false, http: false },
    dereference: { circular: false },
  })
}

const model = await validate(document)
const operations = Object.values(model.paths).map(({ post }) => post)
const response = (op, status, type = json) => op.responses[status].content[type]

test('OpenAPI 3.0.3 en ambos formatos, con servidor ficticio y referencias locales', async () => {
  const yaml = parse(readFileSync('trumi-otp.yaml', 'utf8'), { maxAliasCount: 0 })
  assert.deepEqual(yaml, document)
  assert.equal(model.openapi, '3.0.3')
  assert.equal(model.info.version, '0.1.0-rc.4')
  assert.deepEqual(model.servers.map(({ url }) => url), ['https://api.example.invalid'])
  for (const ref of ['file.json#/Send', '#/components/schemas/Missing']) {
    const invalid = structuredClone(document)
    invalid.components.schemas.Send = { $ref: ref }
    await assert.rejects(validate(invalid))
  }
})

// A change to the wire format requires an explicit compatibility review.
// Examples and prose can evolve independently. JSON key order is immaterial.
function fingerprint({ paths, security, components }) {
  return digest(JSON.stringify({ paths, security, components }, function (key, value) {
    if (['description', 'summary'].includes(key) && typeof value === 'string') return
    if (['example', 'examples'].includes(key) && (this.schema || this.type)) return
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]]))
    }
    return value
  }))
}

test('se conservan rutas, seguridad, parámetros, esquemas y respuestas', () => {
  const expected = 'beb1db1fc231a2a6e93d86b3d29a94b699ada3520292f11cea0782032848da32'
  assert.equal(fingerprint(document), expected, 'Revisar compatibilidad del contrato HTTP')
  const invalid = structuredClone(document)
  delete invalid.paths['/v1/challenges/verify'].post.responses[410]
  assert.notEqual(fingerprint(invalid), expected)
})

test('las cinco solicitudes POST requieren las tres cabeceras juntas', () => {
  assert.equal(operations.length, 5)
  assert.deepEqual(model.security, [{ ApiKey: [], Timestamp: [], Signature: [] }])
  for (const [key, name] of Object.entries({
    ApiKey: 'X-API-Key', Timestamp: 'X-Timestamp', Signature: 'X-Signature',
  })) {
    const scheme = model.components.securitySchemes[key]
    assert.deepEqual([scheme.type, scheme.in, scheme.name], ['apiKey', 'header', name])
  }
  for (const path of Object.values(model.paths)) {
    assert.deepEqual(Object.keys(path), ['post'])
    assert.equal(path.post.security, undefined)
  }
})

function checkExamples(part, label) {
  const examples = Object.values(part.examples ?? {}).map(example => example.value)
  if (Object.hasOwn(part, 'example')) examples.push(part.example)
  const matches = ajv.compile(part.schema)
  for (const example of examples) {
    assert.ok(matches(example), 'Ejemplo inválido en ' + label)
  }
  return examples.length
}

test('los ejemplos de parámetros, cabeceras, solicitudes y respuestas cumplen el esquema', () => {
  let count = 0
  for (const op of operations) {
    for (const param of op.parameters ?? []) checkExamples(param, param.name)
    for (const [status, part] of Object.entries({ body: op.requestBody, ...op.responses })) {
      const label = op.operationId + ' ' + status
      for (const header of Object.values(part?.headers ?? {})) checkExamples(header, label)
      for (const media of Object.values(part?.content ?? {})) count += checkExamples(media, label)
    }
  }
  assert.equal(count, 34)
  const header = model.components.headers.Cached
  assert.throws(() => checkExamples({ ...header, example: true }, 'Cached'), /Ejemplo inválido/)
})

test('canales, verificación anterior, aserción inválida y error sin código', () => {
  for (const name of ['Send', 'Created', 'Resent']) {
    const channel = model.components.schemas[name].properties.channel
    assert.deepEqual(channel.enum, ['email', 'sms', 'whatsapp'])
    assert.equal(ajv.validate(channel, 'other'), false)
  }
  const result = response(model.paths['/v1/challenges/verify'].post, 200)
  const { assertionToken, ...missing } = result.examples.new.value
  assert.equal(ajv.validate(result.schema, missing), false)
  assert.equal(ajv.validate(result.schema, { ...result.examples.prior.value, assertionToken }), false)
  const validation = response(model.paths['/v1/challenges/validate-assertion'].post, 200)
  for (const change of [{ valid: false }, { status: 'FAILED' }]) {
    assert.equal(ajv.validate(validation.schema, { ...validation.example, ...change }), false)
  }
  assert.equal(ajv.validate(model.components.schemas.Error, { message: 'Error' }), false)
})

for (const path of ['/v1/challenges/send', '/v1/challenges/{id}/resend']) {
  const op = model.paths[path].post
  test(op.operationId + ' distingue caché, esperas, conflictos y admisión', () => {
    assert.equal(response(op, 202, text).example, 'Processing')
    assert.equal(response(op, 403).example.error, 'SERVICE_NOT_CONTRACTED')
    assert.equal(response(op, 409).example.error, 'OTP_ATTEMPT_ALREADY_RECORDED')
    assert.equal(response(op, 409, text).example, 'Idempotency-Key reused with different payload')
    const { unavailable, unconfirmed } = response(op, 503).examples
    assert.equal(unavailable.value.error, 'CONTRACT_STATUS_UNAVAILABLE')
    assert.equal(unconfirmed.value.error, 'OTP_PUBLISH_UNCONFIRMED')
    for (const [status, part] of Object.entries(op.responses)) {
      if (status !== '202') assert.equal(part.headers['X-Idempotency-Cached'].example, 'true')
    }
    assert.equal(ajv.validate(op.responses[429].headers['Retry-After'].schema, -1), false)
  })
}

function sign(path, body) {
  const payload = ['POST', path, fixture.timestampSec, digest(body)].join('\n')
  return 'sha256=' + createHmac('sha256', fixture.apiSecret).update(payload).digest('hex')
}

test('cada operación tiene un vector sintético de firma', () => {
  assert.equal(fixture.apiSecret, 'example-not-a-credential')
  assert.equal(fixture.apiKey, 'SYNTHETIC-FOR-LOCAL-QA')
  assert.equal(fixture.vectors.length, 5)
  assert.deepEqual(new Set(fixture.vectors.map(v => v.operationId)), new Set(operations.map(op => op.operationId)))
})

for (const [route, { post }] of Object.entries(model.paths)) {
  test(post.operationId + ' reproduce la firma y detecta cambios de ruta o cuerpo', () => {
    const vector = fixture.vectors.find(v => v.operationId === post.operationId)
    const path = route.replace('{id}', model.components.parameters.ChallengeId.example)
    const body = post.requestBody ? JSON.stringify(post.requestBody.content[json].example) : ''
    assert.equal(vector.method, 'POST')
    assert.equal(path, vector.path)
    assert.equal(body, vector.bodyText)
    assert.equal(digest(body), vector.bodyHash)
    assert.equal(sign(path, body), vector.signature)
    assert.notEqual(sign(path + '/', body), vector.signature)
    assert.notEqual(sign(path, body + ' '), vector.signature)
  })
}
