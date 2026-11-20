// Host admission: every /dsh-running-panel/* route must pass the host's connection.admit() before its handler runs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, admitRequest, AUTH_UNAVAILABLE } from '../index.js'

const req = (over = {}) => ({ method: 'GET', url: '/dsh-running-panel/snapshot', headers: { host: 'localhost:3094' }, socket: { remoteAddress: '127.0.0.1' }, ...over })

test('admit(): rejection statuses are passed through', () => {
  assert.equal(admitRequest({ admit: () => ({ rejection: 401 }) }, req()), 401)
  assert.equal(admitRequest({ admit: () => ({ rejection: 403 }) }, req()), 403)
})

test('admit(): only the owner Peer is let through', () => {
  assert.equal(admitRequest({ admit: () => ({ peer: { principal: { kind: 'owner' } } }) }, req()), 0)
  assert.equal(admitRequest({ admit: () => ({ peer: { principal: { kind: 'remote' } } }) }, req()), 403)
  assert.equal(admitRequest({ admit: () => ({ peer: {} }) }, req()), 403)
  assert.equal(admitRequest({ admit: () => ({}) }, req()), 403)
})

test('admit(): a gate that throws or answers garbage never admits', () => {
  assert.equal(admitRequest({ admit: () => { throw new Error('boom') } }, req()), 403)
  assert.equal(admitRequest({ admit: () => null }, req()), 403)
})

test('older hosts: requestRejection() is used when admit() is missing', () => {
  assert.equal(admitRequest({ requestRejection: () => undefined }, req()), 0)
  assert.equal(admitRequest({ requestRejection: () => 401 }, req()), 401)
  assert.equal(admitRequest({ requestRejection: () => { throw new Error('boom') } }, req()), 403)
})

test('no usable auth service: refused (503) for every peer, loopback included', () => {
  assert.equal(AUTH_UNAVAILABLE, 503)
  assert.equal(admitRequest(undefined, req()), 503)
  assert.equal(admitRequest(null, req()), 503)
  assert.equal(admitRequest({}, req()), 503)
  assert.equal(admitRequest({ admit: 'yes', requestRejection: 0 }, req()), 503)
  assert.equal(admitRequest(undefined, req({ socket: { remoteAddress: '::ffff:127.0.0.1' }, headers: { host: '127.0.0.1:3094' } })), 503)
  assert.equal(admitRequest(undefined, req({ socket: { remoteAddress: '192.168.1.20' } })), 503)
})

async function routesWith(connection) {
  const routes = new Map()
  const disposers = []
  const services = { sessions: { get() {}, list: () => [] }, connection }
  apply({
    sessions: services.sessions, get: (name) => services[name], on() {},
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d); return d },
    webServer: { register(row) { routes.set(row.path, row.handler); return () => {} } },
  })
  const call = (path, over = {}) => new Promise((done) => {
    const res = {
      status: 0, body: '',
      writeHead(s) { this.status = s; return this }, setHeader() {}, write(c) { this.body += c; return true },
      end(c) { if (c) this.body += c; done(this) }, on() {}, once() {}, flushHeaders() {},
    }
    routes.get(path)(req({ url: path, method: 'POST', headers: { host: 'localhost:3094', 'content-type': 'application/json' }, ...over }), res)
  })
  const dispose = async () => { for (const d of disposers.reverse()) await d() }
  return { routes, call, dispose }
}

test('missing connection service: every route, search included, answers 503 from a loopback peer', async () => {
  const { routes, call, dispose } = await routesWith(undefined)
  try {
    assert.ok(routes.has('/dsh-running-panel/search'))
    for (const path of routes.keys()) {
      const result = await call(path)
      assert.equal(result.status, 503, `${path} should be refused`)
      assert.match(result.body, /authentication service unavailable/i, `${path} body`)
    }
  } finally {
    await dispose()
  }
})

test('connection service without admit() or requestRejection(): every route answers 503', async () => {
  const { routes, call, dispose } = await routesWith({ somethingElse() {} })
  try {
    for (const path of routes.keys()) assert.equal((await call(path)).status, 503, path)
  } finally {
    await dispose()
  }
})

test('every registered route answers the rejection and never reaches its handler', async () => {
  const routes = new Map()
  const disposers = []
  let admits = 0
  const services = {
    sessions: { get() {}, list: () => [] },
    connection: { admit: () => { admits++; return { rejection: 401 } } },
  }
  apply({
    sessions: services.sessions, get: (name) => services[name], on() {},
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d); return d },
    webServer: { register(row) { routes.set(row.path, row.handler); return () => {} } },
  })
  try {
    assert.ok(routes.size >= 16, `expected all routes registered, got ${routes.size}`)
    for (const [path, handler] of routes) {
      const result = await new Promise((done) => {
        const res = {
          status: 0, body: '',
          writeHead(s) { this.status = s; return this }, setHeader() {}, write(c) { this.body += c; return true },
          end(c) { if (c) this.body += c; done(this) }, on() {}, once() {}, flushHeaders() {},
        }
        handler(req({ url: path, method: 'POST', headers: { host: 'localhost:3094', 'content-type': 'application/json' } }), res)
      })
      assert.equal(result.status, 401, `${path} should be refused`)
      assert.match(result.body, /login required/i, `${path} body`)
    }
    assert.equal(admits, routes.size)
  } finally {
    for (const d of disposers.reverse()) await d()
  }
})

test('profileDrift: uninstalled-but-loaded and installed-but-not-loaded bundles', async () => {
  const { profileDrift } = await import('../index.js')
  assert.deepEqual(profileDrift(['a', 'b', 'c'], ['a', 'c', 'd']), { removed: ['b'], added: ['d'] })
  assert.deepEqual(profileDrift(['a'], ['a']), { removed: [], added: [] })
  assert.deepEqual(profileDrift(null, undefined), { removed: [], added: [] })
})

test('parkedSaving: full catalog lines minus the cold hint, never negative', async () => {
  const { parkedSaving } = await import('../index.js')
  assert.deepEqual(parkedSaving([{ lineChars: 400 }, { lineChars: 200 }], 100), { fullChars: 600, netChars: 500, perRequest: 125 })
  assert.equal(parkedSaving([{ lineChars: 40 }], 100).perRequest, 0)
  assert.equal(parkedSaving([], 0).perRequest, 0)
  assert.equal(parkedSaving(null, 0).perRequest, 0)
})

test('batchLabel: single skill, router suite, shared prefix, tag majority, then date', async () => {
  const { batchLabel } = await import('../index.js')
  const none = { majorOf: () => '', isRouter: () => false }
  const at = new Date(2026, 10, 14, 21, 10).getTime()
  assert.equal(batchLabel(at, [{ name: 'craft-anything' }], none).zh, 'craft-anything')
  assert.equal(batchLabel(at, ['ai-film-router', 'film-acting', 'film-synopsis'], { ...none, isRouter: (n) => n === 'ai-film-router' }).zh, 'ai-film-router 套件')
  assert.equal(batchLabel(at, ['3d-wood', '3d-metal', '3d-sky', 'leaves'], none).zh, '3d-* 系列')
  assert.equal(batchLabel(at, ['wood', 'metal', 'sky'], { ...none, majorOf: (n) => (n === 'sky' ? '天空' : '三维材质') }).zh, '三维材质 · 3 个')
  assert.equal(batchLabel(at, ['3d-a', '3d-b', '3d-c', 'p', 'q', 'r', 's', 't'], none).zh, '3d-* 等 8 个')
  assert.equal(batchLabel(at, ['wood', 'metal'], none).zh, '11-14 21:10 安装 · 2 个')
})
