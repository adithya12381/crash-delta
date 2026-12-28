import { spawn } from 'child_process'
console.log('⏳ Public link eka hadamin pawathi...')
const cf = spawn('cloudflared', ['tunnel', '--url', 'http://localhost:3000', '--protocol', 'http2'])
let shown = false
const scan = (d) => {
  const m = d.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
  if (m && !shown) {
    shown = true
    console.log('\n========================================')
    console.log('🌐 OYAGE PUBLIC LINK EKA:')
    console.log(`${m[0]}/crash_delta`)
    console.log('========================================\n')
    console.log('✅ Meka open karala thiyana kam link eka wada!')
  }
}
cf.stdout.on('data', scan)
cf.stderr.on('data', scan)
cf.on('close', () => console.log('❌ Tunnel closed. Nawatha "node tunnel.mjs" gahanna.'))
