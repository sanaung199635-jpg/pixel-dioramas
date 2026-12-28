import { createServer } from 'vite'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const s = await createServer({ root: join(dirname(fileURLToPath(import.meta.url)), '..') }); await s.listen(); s.printUrls()
