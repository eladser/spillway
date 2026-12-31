// node tools/clip.mjs [seconds] [fps] [width] [height] [output] : films the page frame by frame on a fixed clock, so the clip is smooth on any machine
import { spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
mkdirSync('out', { recursive: true })
const secs = +process.argv[2] || 14, fps = +process.argv[3] || 30, W = +process.argv[4] || 1920, H = +process.argv[5] || 1080, out = process.argv[6] ?? 'out/clip.mp4'
const api = 'http://localhost:9444/', sleep = ms => new Promise(r => setTimeout(r, ms))
const br = new WebSocket((await (await fetch(api + 'json/version')).json()).webSocketDebuggerUrl); await new Promise(r => br.onopen = r)
const id = await new Promise(r => { br.onmessage = e => r(JSON.parse(e.data).result.targetId); br.send(JSON.stringify({ id: 1, method: 'Target.createTarget', params: { url: 'about:blank', newWindow: true } })) }); br.close()
const ws = new WebSocket('ws://localhost:9444/devtools/page/' + id), calls = new Map(); let n = 0; await new Promise(r => ws.onopen = r)
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { calls.get(m.id)?.(m.result); calls.delete(m.id) } else if (m.method == 'Runtime.exceptionThrown') console.log(m.params.exceptionDetails.exception?.description) }
const cdp = (method, params = {}) => new Promise(r => { calls.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) }), ev = async x => (await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value
await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false })
// the page's own loop is held, and stepped by hand once it is ready
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{ const raf = requestAnimationFrame.bind(window); let held, t = 0, film = false
  window.requestAnimationFrame = f => film ? (held = f, 0) : raf(x => { t = x; f(x) })
  // the sound is worked out afterwards, on the film's clock
  window.AudioContext = function () { const C = window.__rec = new OfflineAudioContext(1, 48000 * ${secs}, 48000); Object.defineProperty(C, 'currentTime', { get: () => window.__ft || 0 }); C.resume = C.suspend = async () => {}; return C }
  window.__film = () => { film = true; return new Promise(r => setTimeout(r, 300)) }
  window.__step = ms => new Promise(r => raf(() => { const f = held; held = null; f(t += ms); raf(r) })) }` })
await cdp('Page.navigate', { url: 'file:///' + process.cwd().replaceAll('\\', '/') + '/index.html?q=3' })
while (!await ev('window.__ready')) await sleep(200)
await ev('__film()'); await ev(`document.getElementById('hint').hidden = document.querySelector('nav').hidden = true; c.dispatchEvent(new Event('pointerup')); __look(.085,.165,1)`)
// a hand that drags down the slope
const path = [[.333, .662], [.292, .731], [.25, .815], [.203, .889], [.17, .93]], t0 = .45, dur = 1.9
const at = k => { const x = Math.min(.9999, Math.max(0, k)) * (path.length - 1), i = x | 0, f = x - i; return path[i].map((v, j) => v + (path[i + 1][j] - v) * f) }
await ev(`{ const d = document.createElement('i'); d.id = 'cur'; d.style.cssText = 'position:fixed;width:52px;height:52px;margin:-29px;border-radius:50%;border:3px solid #fff;background:#fff6;opacity:0;pointer-events:none;box-shadow:0 0 16px #000a'; document.body.append(d) }`)
const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', fps, '-i', '-', '-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'slow', '-crf', 20, 'out/silent.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] })
const mouse = (type, [x, y], buttons) => cdp('Input.dispatchMouseEvent', { type, x: x * W, y: y * H, button: 'left', buttons, clickCount: 1 })
const s0 = Date.now(); let down = false
for (let f = 0; f < secs * fps; f++) {
  const t = f / fps, k = (t - t0) / dur, ease = k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k), p = at(ease)
  if (k >= 0 && !down && k < 1) { down = true; await mouse('mousePressed', p, 1) } else if (down && k < 1) await mouse('mouseMoved', p, 1); else if (down) { down = false; await mouse('mouseReleased', p, 0) }
  const o = Math.max(0, Math.min(1, (t - t0 + .7) * 3, (t0 + dur + .5 - t) * 3)), u = Math.max(0, Math.min(1, (t - t0 - dur + .4) / 6.5)), z = u * u * (3 - 2 * u)
  await ev(`__ft = ${t}; cur.style.cssText += ';left:${p[0] * 100}%;top:${p[1] * 100}%;opacity:${o}'; __look(${.085 - .15 * z}, ${.165 - .075 * z}, ${1 - .2 * z}); __step(${1000 / fps / 2}).then(() => __step(${1000 / fps / 2}))`)
  ff.stdin.write(Buffer.from((await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 96 })).data, 'base64'))
}
ff.stdin.end(); await new Promise(r => ff.on('close', r))
writeFileSync('out/sound.raw', Buffer.from(await ev(`__rec.startRendering().then(b => { const d = new Uint8Array(b.getChannelData(0).buffer); let s = ''; for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i, i + 8192)); return btoa(s) })`), 'base64'))
const mux = spawn('ffmpeg', ['-v', 'error', '-y', '-i', 'out/silent.mp4', '-f', 'f32le', '-ar', 48000, '-ac', 1, '-i', 'out/sound.raw', '-af', `afade=in:d=0.4,afade=out:st=${secs - .5}:d=0.5`, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ac', 2, '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' }); if (await new Promise(r => mux.on("close", r))) throw Error("ffmpeg failed")
for (const f of ['out/silent.mp4', 'out/sound.raw']) rmSync(f)
console.log(`${secs}s at ${fps} fps in ${((Date.now() - s0) / 1000).toFixed(0)} s`)
await fetch(api + 'json/close/' + id); process.exit()
