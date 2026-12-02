import { statsRouter } from './stats/happy-hour'
import express from 'express'
import type { Result } from './wallet/wallet'
import { createStore, earn, getBalance, redeem, transfer } from './wallet/wallet'

function send<T>(res: express.Response, result: Result<T>): void {
  if (result.ok) {
    res.status(200).json(result.value)
  } else {
    res.status(400).json({ error: result.error })
  }
}

export function createApp(): express.Express {
  const app = express()
  app.use(express.json())
  app.use(statsRouter)


  // Mỗi app có kho dữ liệu riêng
  const store = createStore()

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  app.post('/customers/:id/earn', (req, res) => {
    const body = req.body ?? {}
    send(res, earn(store, req.params.id, { amount: body.amount, at: body.at }))
  })

  app.post('/customers/:id/redeem', (req, res) => {
    const body = req.body ?? {}
    send(res, redeem(store, req.params.id, { points: body.points, at: body.at }))
  })

  app.post('/customers/:id/transfer', (req, res) => {
    const body = req.body ?? {}
    send(res, transfer(store, req.params.id, { to: body.to, points: body.points, at: body.at }))
  })

  app.get('/customers/:id/balance', (req, res) => {
    send(res, getBalance(store, req.params.id, { at: req.query.at }))
  })

  return app
}
