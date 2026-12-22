// Headless screenshots and timings. node tools/shoot.mjs <outdir> [q=high] [w=1280] [h=720] <<< 'name|js to run before the shot' lines
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
const [out, ...rest] = process.argv.slice(2), o = Object.fromEntries(rest.map(a => a.split('='))), W = +(o.w || 1280), H = +(o.h || 720), base = o.url || 'http://localhost:5199/real-world/'
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${W},${H}`, '--hide-scrollbars', ...(o.free ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []), '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: W, height: H, deviceScaleFactor: +(o.dpr || 1), isMobile: !!o.mobile, hasTouch: !!o.mobile } })
const p = await b.newPage(), errs = []; p.on('console', m => { if (['error', 'warn'].includes(m.type())) errs.push(m.text().slice(0, 1500)) }); p.on('pageerror', e => errs.push('page: ' + e.message + (e.stack || '').split('\n').slice(0, 4).join(' | ')))
const t0 = Date.now(); await p.goto(`${base}?${o.live ? '' : 'dev&'}q=${o.q || 'high'}${o.args ? '&' + o.args : ''}`)
for (let i = 0; i < (+(o.wait || 40)) * 5; i++) { if (await p.evaluate(() => !!window.__world?.ready).catch(() => false)) break; if (errs.some(e => e.startsWith('page:'))) break; await new Promise(f => setTimeout(f, 200)) }
console.log('ready after', ((Date.now() - t0) / 1000).toFixed(1), 's'); if (errs.length) console.log([...new Set(errs)].slice(0, 12).join('\n'))
const lines = fs.readFileSync(0, 'utf8').split('\n').filter(Boolean)
for (const l of lines) {
  const i = l.indexOf('|'), name = l.slice(0, i), js = l.slice(i + 1), n0 = errs.length
  try { const r = await p.evaluate(async (js, n) => { const w = window.__world; w.auto = false; const r = await (0, eval)(`(async(w)=>{${js}})`)(w); for (let k = 0; k < 90 && w.trees && (k < 2 || w.trees.pending > 0); k++) { w.trees.stream(200); w.step(0) } for (let i = 0; i < n; i++) { w.step(1 / 60); if (w.E.snap > 0 || i % 4 === 3) await new Promise(f => setTimeout(f, 8)) } return r }, js, +(o.n || 40)); if (r !== undefined) console.log(name, JSON.stringify(r)) } catch (e) { console.log(name, 'failed', e.message.slice(0, 400)) }
  if (!o.noshot && !name.startsWith('_')) await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: +(o.jq || 88) }); if (errs.length > n0) console.log(name, errs.slice(n0, n0 + 4).join('\n'))
}
await b.close()
