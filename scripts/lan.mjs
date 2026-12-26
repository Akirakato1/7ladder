import { networkInterfaces } from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Bind only one private interface. Never generate QR codes for localhost,
// a wildcard, or a public interface on a laptop with multiple networks.
const adapters = Object.entries(networkInterfaces())
  .flatMap(([name, entries]) => entries.map(({ address }) => ({ name, address })))
  .filter(({ address }) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address))
  .sort((a, b) => priority(a.name) - priority(b.name))

function priority(name) {
  if (/virtual|vEthernet|WSL|VPN|docker|bridge/i.test(name)) return 3
  if (/wi-?fi|wlan|wireless|^en0$/i.test(name)) return 0
  return 1
}

const selected = process.argv[2] ? adapters.find(a => a.address === process.argv[2]) : adapters[0]
if (!selected) {
  console.error('No matching private IPv4 address. Connect to your home network, or use npm run dev.')
  process.exit(1)
}

console.log('Open this address on the board and phones on the same trusted network:')
console.log('http://' + selected.address + ':8788  (' + selected.name + ')')
for (const other of adapters.filter(a => a !== selected)) {
  console.log('For ' + other.name + ' instead, use npm run dev:lan -- ' + other.address)
}
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url))
const child = spawn(process.execPath, [
  wrangler, 'dev', '--local', '--ip', selected.address, '--port', '8788', '--persist-to', '.wrangler/lan',
  '--inspector-ip', '127.0.0.1', '--inspector-port', '9230', '--show-interactive-dev-session=false',
], {
  stdio: 'inherit',
  env: { ...process.env, X_LOCAL_EXPLORER: 'false', X_LOCAL_OBSERVABILITY: 'false' },
})
child.on('exit', code => { process.exitCode = code ?? 0 })
