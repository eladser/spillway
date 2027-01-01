// node tools/check.mjs : runs the page in the debug Chrome on :9444 and asserts the parts a still can't show
import assert from 'node:assert'
import { mkdirSync, writeFileSync } from 'node:fs'
mkdirSync('out', { recursive: true })
const base = process.env.URL ?? 'file:///' + process.cwd().replaceAll('\\', '/') + '/index.html', api = 'http://localhost:9444/', sleep = ms => new Promise(r => setTimeout(r, ms))
const br = new WebSocket((await (await fetch(api + 'json/version')).json()).webSocketDebuggerUrl); await new Promise(r => br.onopen = r)
let bn = 0; const bw = new Map(); br.onmessage = e => { const m = JSON.parse(e.data); bw.get(m.id)?.(m.result) }
const newTab = () => new Promise(r => { bw.set(++bn, x => r(x.targetId)); br.send(JSON.stringify({ id: bn, method: 'Target.createTarget', params: { url: 'about:blank', newWindow: true } })) })
async function open(query, { ready = true, inject, w = 1920, h = 1080, phone = false } = {}) {
  const id = await newTab(), ws = new WebSocket('ws://localhost:9444/devtools/page/' + id), calls = new Map(), errs = []; let n = 0
  await new Promise(r => ws.onopen = r)
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { calls.get(m.id)?.(m.result); calls.delete(m.id) } else if (m.method == 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description); else if (m.method == 'Runtime.consoleAPICalled' && m.params.type == 'error') errs.push(m.params.args.map(a => a.value).join(' ')) }
  const cdp = (method, params = {}) => new Promise(r => { calls.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
  const ev = async x => (await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value
  await cdp('Runtime.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: phone ? 3 : 1, mobile: phone }); if (inject) { await cdp('Page.enable'); await cdp('Page.addScriptToEvaluateOnNewDocument', { source: inject }) }; await cdp('Page.navigate', { url: base + query })
  const t = Date.now(); while (ready && !await ev('window.__ready')) { if (Date.now() - t > 30000) throw Error('never ready ' + query + ' ' + errs); await sleep(150) }
  return { cdp, ev, errs, took: Date.now() - t, shot: async f => writeFileSync(f, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64')), close: async () => { ws.close(); await fetch(api + 'json/close/' + id) } }
}
const done = m => console.log('ok  ', m)
try {
  let p = await open('?byhand'); await sleep(1500); await p.shot('out/byhand.png'); assert.deepEqual(p.errs, []); done('runs without float filtering, ' + Math.round(await p.ev('__fps')) + ' fps'); await p.close()
  p = await open('?warm=60'); let s = await p.ev('__state()'); assert(s.owed > 0, 'should still owe steps'); await p.shot('out/short-warm.png'); const o = s.owed; await sleep(1500); s = await p.ev('__state()'); assert(s.owed < o); assert.deepEqual(p.errs, []); done(`short warm-up catches up, ${o} -> ${s.owed} steps owed`)
  const before = await p.ev('__yaw()'), touch = (type, pts) => p.cdp('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
  await touch('touchStart', [[800, 600], [1000, 600]]); for (let i = 1; i < 9; i++) await touch('touchMove', [[800 - i * 20, 600], [1000 - i * 20, 600]]); await touch('touchEnd', []); await sleep(200)
  assert.equal((await p.ev('__state()')).dug, 0, 'looking should not dig')
  assert(Math.abs(await p.ev('__yaw()') - before) > .1, 'two fingers should turn the view'); done('two fingers look')
  await touch('touchStart', [[700, 750]]); for (let i = 1; i < 9; i++) await touch('touchMove', [[700 - i * 20, 750 + i * 20]]); await touch('touchEnd', []); await sleep(200)
  assert((await p.ev('__state()')).dug > 3, 'one finger should dig'); assert.deepEqual(p.errs, []); done('one finger digs'); await p.close()
  const said = "document.getElementById('hint').textContent"
  p = await open('', { ready: false, inject: "Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined })" }); await sleep(800); assert.match(await p.ev(said), /needs WebGPU/); await p.shot('out/no-webgpu.png'); await p.close(); done('says so without WebGPU')
  p = await open('', { ready: false, inject: "GPUAdapter.prototype.requestDevice = () => Promise.reject(Error('no'))" }); await sleep(800); assert.match(await p.ev(said), /could not start/); await p.close(); done('says so when the graphics card refuses')
  p = await open('?q=9'); assert.equal((await p.ev('__state()')).lvl, 3); await p.close(); done('odd ?q values are safe')
  p = await open('', { inject: "{ const raf = requestAnimationFrame.bind(window); let l = 0; window.requestAnimationFrame = f => raf(function t(n) { if (n - l < 32) return raf(t); l = n; f(n) }) }" }); await sleep(5000); s = await p.ev('__state()'); assert.equal(s.lvl, 3, s.log.join(' | ')); await p.close(); done('a 30 Hz screen keeps full quality')
  p = await open('', { inject: "{ const raf = requestAnimationFrame.bind(window); let l = 0; window.requestAnimationFrame = f => raf(function t(n) { if (n - l < 32) return raf(t); l = n; f(n) }) } const has = GPUSupportedFeatures.prototype.has; GPUSupportedFeatures.prototype.has = function (f) { return f != 'timestamp-query' && has.call(this, f) }" }); await sleep(5000); s = await p.ev('__state()'); assert.equal(s.lvl, 3, s.log.join(' | ')); await p.close(); done('and does so without GPU timers')
  p = await open('', { inject: "setTimeout(() => Promise.reject(Error('from an extension')), 300); setTimeout(() => { throw Error('another') }, 400)" }); assert.match(await p.ev(said), /Drag/); await p.close(); done("ignores other people's errors")
  p = await open(''); const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(1200) }, peak = async () => +(await p.ev('__au()')).split('peak ')[1]
  await click(900, 800); assert(await peak() > .05, 'a click should start the sound'); await p.ev("document.getElementById('mute').click()"); await sleep(1500); assert.equal(await peak(), 0); assert.equal((await p.ev('__state()')).dug, 1); await p.close(); done('sound starts with a click and mutes')
  p = await open('', { inject: "const rd = GPUAdapter.prototype.requestDevice; GPUAdapter.prototype.requestDevice = async function (d) { return window.__dev = await rd.call(this, d) }" }); await p.ev('__dev.destroy()'); await sleep(500); assert.match(await p.ev(said), /Reload/); assert.equal(await p.ev("getComputedStyle(document.getElementById('c')).display"), 'none'); await p.shot('out/lost.png'); await p.close(); done('says so when the graphics card goes away')
  // skipping idle tiles must give the same lava as stepping the whole grid, before and after digging
  const grid = "{ const ct = GPUDevice.prototype.createTexture; window.requestAnimationFrame = f => { window.__tick = f }; GPUDevice.prototype.createTexture = function (d) { window.__d = this; const t = ct.call(this, d); if (d.format == 'rgba32float') window.__lava ??= t; return t } } window.__sum = async () => { const b = __d.createBuffer({ size: 1 << 24, usage: 9 }), e = __d.createCommandEncoder(); e.copyTextureToBuffer({ texture: __lava }, { buffer: b, bytesPerRow: 16384 }, [1024, 1024]); __d.queue.submit([e.finish()]); await b.mapAsync(1); let h = 0; for (const x of new Uint32Array(b.getMappedRange())) h = Math.imul(h ^ x, 16777619) >>> 0; return h }; window.__run = async n => { window.__clock ??= performance.now() + 1e4; for (let i = 0; i < n; i++) __tick(__clock += 1000 / 60); await __d.queue.onSubmittedWorkDone(); return __sum() }"
  const sums = await Promise.all([0, 1].map(async tiles => { const p = await open('?q=0&warm=25000&tiles=' + tiles, { ready: false, inject: grid }); while (!await p.ev('!!window.__tick')) await sleep(100); const r = [await p.ev('__sum()'), await p.ev('__dig([[.33,.66],[.25,.81],[.17,.93]]); __run(300)')]; assert.deepEqual(p.errs, []); await p.close(); return r }))
  assert(sums[0][0] && sums[0][0] != sums[0][1]); assert.deepEqual(sums[0], sums[1]); done('skipping idle ground changes nothing')
  p = await open('?tiles=1'); await p.ev('(() => { const burn = () => { const t = performance.now(); while (performance.now() - t < 320); requestAnimationFrame(burn) }; burn() })()'); await sleep(9000); s = await p.ev('__state()'); assert.equal(s.lvl, 0, s.log.join(' | ')); await p.close(); done('three frames a second drops to the lowest level')
  p = await open('', { w: 390, h: 844, phone: true }); await sleep(1500); await p.shot('out/phone.png'); assert.deepEqual(p.errs, []); console.log('     phone:', JSON.stringify(await p.ev('__state()'))); await p.close(); done('runs on a phone-sized screen')
  p = await open(''); await sleep(1000); s = await p.ev('__state()'); console.log('     alone: level', s.lvl)
  // a slow machine: each quality level burns a fixed time per frame (33 ms would look like a 30 Hz screen)
  await p.ev(`(cost => { const burn = () => { const t = performance.now(); while (!window.__calm && performance.now() - t < cost[__state().lvl]); requestAnimationFrame(burn) }; burn() })([3, 14, 40, 60])`)
  const seen = []; for (let i = 0; i < 16 && (seen.length < 5 || new Set(seen.slice(-5)).size > 1); i++) { await sleep(1000); seen.push((await p.ev('__state()')).lvl) }
  console.log('     slow machine, level each second:', seen.join(' ')); assert.equal(seen.at(-1), 1, 'should settle on the best level that stays smooth'); assert((await p.ev('__state()')).log.some(l => l.startsWith('frame')), 'should have dropped by the clock')
  await p.ev('window.__calm = 1; __retry()'); for (let i = 0; i < 25 && (await p.ev('__state()')).lvl < 3; i++) await sleep(1000); s = await p.ev('__state()'); console.log('     ' + s.log.join(' | ')); assert(s.lvl > 1, 'should climb back once it is calm'); assert.deepEqual(p.errs, []); await p.close(); done('steps down when slow, climbs back when calm'); await p.close()
} finally { for (const t of await (await fetch(api + 'json')).json()) if (t.url.startsWith(base)) await fetch(api + 'json/close/' + t.id) }
process.exit()
