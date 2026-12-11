import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const child = spawn(process.execPath, ['--test', '--test-timeout=120000', '--test-concurrency=2', ...process.argv.slice(2)], {
  cwd: fileURLToPath(new URL('./', import.meta.url)), stdio: 'inherit',
})
child.once('error', error => { console.error(error.message); process.exitCode = 1 })
child.once('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0) })
