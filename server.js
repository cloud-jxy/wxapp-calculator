const express = require('express')

const app = express()
const port = Number(process.env.PORT) || 8080

app.use(express.json())

app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'express-eaeg',
    port,
    time: new Date().toISOString()
  })
})

app.get('/health', (req, res) => {
  res.json({ status: 'ok' })
})

app.listen(port, '0.0.0.0', () => {
  console.log(`[server] listening on 0.0.0.0:${port}`)
})
