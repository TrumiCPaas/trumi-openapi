import { readFileSync, writeFileSync } from 'node:fs'
import { Document, isScalar, visit } from 'yaml'

const spec = JSON.parse(readFileSync('trumi-otp.json', 'utf8'))
const yaml = new Document(spec)

// Keep timestamps as strings, even with importers that use YAML 1.1.
visit(yaml, (_, node) => {
  if (isScalar(node) && typeof node.value === 'string' && /^\d{4}-\d\d-\d\dT/.test(node.value)) {
    node.type = 'QUOTE_DOUBLE'
  }
})
writeFileSync('trumi-otp.yaml', yaml.toString({ lineWidth: 100 }))
