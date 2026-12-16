const express = require('express')
const path = require('path')

const app = express()
const port = Number(process.env.PORT) || 8080

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.sendStatus(204)
  next()
})

app.use(express.json())

// 托管 Web 版计算器页面，访问 / 时返回 index.html
app.use(express.static(path.join(__dirname, 'public')))

app.get('/api/info', (req, res) => {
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

// 计算历史：内存存储，容器生命周期内有效，最多保留 100 条
const history = []
const MAX_HISTORY = 100

app.get('/api/history', (req, res) => {
  res.json({ ok: true, items: history })
})

app.post('/api/history', (req, res) => {
  const { expression, result } = req.body || {}
  if (typeof expression !== 'string' || typeof result !== 'string') {
    return res.status(400).json({ ok: false, error: 'expression and result are required' })
  }
  const item = {
    id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
    expression,
    result,
    createdAt: new Date().toISOString()
  }
  history.unshift(item)
  if (history.length > MAX_HISTORY) history.length = MAX_HISTORY
  res.json({ ok: true, item })
})

app.delete('/api/history', (req, res) => {
  history.length = 0
  res.json({ ok: true })
})

app.listen(port, '0.0.0.0', () => {
  console.log(`[server] listening on 0.0.0.0:${port}`)
})
