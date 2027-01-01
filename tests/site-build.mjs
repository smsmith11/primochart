import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { chromium } from '@playwright/test'

// Serve only the compiled site at a project URL. Never contact production
// Firebase or GitHub from this test.
const root = new URL('../dist/', import.meta.url)
const site = new URL('http://127.0.0.1/primochart/')
const localChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

test('the launch page, Apple icon, install icons and Shortcut guide ship with the same branding', async () => {
  const html = await readFile(new URL('index.html', root), 'utf8')
  assert.match(html, /name="apple-mobile-web-app-title" content="LiftFolio"/)
  assert.match(html, /class="brand-name">LiftFolio</)
  const apple = html.match(/<link rel="apple-touch-icon"[^>]*href="([^"]+)"/)?.[1]
  assert.ok(apple)
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'))
  assert.equal(manifest.name, 'LiftFolio')
  assert.equal(manifest.short_name, 'LiftFolio')
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'))
  assert.ok(manifest.icons.some(icon => icon.purpose === 'any'))
  for (const {src, sizes} of [...manifest.icons, {src:apple, sizes:'180x180'}]) {
    const png = await readFile(new URL(src, root))
    assert.equal(png.toString('ascii', 1, 4), 'PNG')
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes)
  }
  const guide = await readFile(new URL('shortcuts/setup.html',root),'utf8')
  assert.match(guide, /class="brand-name">LiftFolio</)
  for (const asset of ['brand.css','liftfolio-12a.svg','wordmark.svg']) {
    assert.ok(existsSync(new URL('icons/' + asset, root)), asset)
  }
})

test('the release opens at the Pages subdirectory and installs with the correct icons, scope and launch URL', async t => {
  const scripts = (await readdir(new URL('assets/', root))).filter(file => file.endsWith('.js'))
  const setup = await readFile(new URL('shortcuts/setup.html', root), 'utf8')
  assert.match(setup, /Liftfolio%20Import%20Steps\.shortcut/)
  const shortcut = await readFile(new URL('shortcuts/Liftfolio%20Import%20Steps.shortcut', root))
  assert.equal(shortcut.subarray(0, 4).toString('ascii'), 'AEA1')
  const continueUrl = 'https://smsmith11.github.io/primochart/?verified=1'
  let includesContinueUrl = false
  const sizes = new Map()
  for (const script of scripts) {
    const bundle = await readFile(new URL('assets/' + script, root), 'utf8')
    sizes.set(new URL('assets/' + script, site).pathname, gzipSync(bundle).length)
    if (bundle.includes(continueUrl)) includesContinueUrl = true
    assert.equal(bundle.includes('demo-primochart'), false, 'Unexpected demo project in ' + script)
  }
  assert.ok(includesContinueUrl, 'Production verification emails must return to the published Pages path')
  const executablePath = process.env.PLAYWRIGHT_CHROME_EXECUTABLE || (existsSync(localChrome) ? localChrome : undefined)
  const browser = await chromium.launch({executablePath})
  try {
    const page = await browser.newPage({serviceWorkers:'block'})
    const problems = []
    const loaded = []
    page.on('pageerror', error => problems.push(error.message))
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.href.startsWith(site.href)) {
        loaded.push(url.pathname)
        const path = new URL(url.pathname.slice(site.pathname.length) || 'index.html', root)
        if (path.href.startsWith(root.href) && existsSync(path)) return route.fulfill({path: decodeURIComponent(path.pathname)})
      }
      problems.push(url.pathname)
      return route.abort()
    })
    await page.goto(site.href)
    await page.getByRole('heading', {name: 'Welcome back'}).waitFor({timeout: 8000})
    // Count the scripts the browser actually requested, once per URL. These
    // are compressed file sizes, independent of connection and runner speed.
    const initial = new Set(loaded.filter(path=>path.endsWith('.js')))
    assert.ok(initial.size && [...initial].every(path=>sizes.has(path)), 'Account for every launch script')
    const sum = bytes=>[...bytes].reduce((a,b)=>a+b,0)
    const startup = sum([...initial].map(path=>sizes.get(path)))
    t.diagnostic('JavaScript gzip bytes at sign-in '+startup+', all application assets '+sum(sizes.values()))
    assert.match(await page.title(), /LiftFolio/)
    const manifestUrl = new URL(await page.locator('[rel=manifest]').getAttribute('href'), site)
    assert.equal(manifestUrl.href, new URL('manifest.webmanifest', site).href)
    const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'))
    for (const key of ['scope','id','start_url']) assert.equal(new URL(manifest[key], manifestUrl).href, site.href)
    assert.equal(manifest.display,'standalone')
    for (const {src, sizes} of manifest.icons) {
      const url = new URL(src, manifestUrl)
      assert.ok(url.href.startsWith(site.href))
      const size = await page.evaluate(async href => {
        const image = new Image()
        image.src = href
        await image.decode()
        return image.naturalWidth + 'x' + image.naturalHeight
      }, url.href)
      assert.equal(size, sizes)
    }
    for (const [width, height, scheme] of [[1366,850,'light'],[390,844,'light'],[320,640,'dark']]) {
      await page.setViewportSize({width,height})
      await page.emulateMedia({colorScheme:scheme, reducedMotion:'reduce'})
      await page.evaluate(() => document.fonts.ready)
      const brand = page.locator('.access-art .brand')
      assert.equal(await brand.locator('.brand-name').textContent(), 'LiftFolio')
      assert.ok(await brand.locator('img').evaluate(async img => {
        await img.decode()
        return img.naturalWidth > 0 && img.clientWidth === img.clientHeight
      }))
      assert.notEqual(await brand.locator('.brand-name').evaluate(el => getComputedStyle(el).maskImage), 'none')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      if (process.env.PRIMO_SCREENSHOTS) await page.screenshot({path: process.env.PRIMO_SCREENSHOTS + '/primo-login-' + width + '.png',fullPage:true})
    }
    await page.goto(site.href+new URL(continueUrl).search)
    await page.getByRole('heading',{name:'Welcome back'}).waitFor()
    await page.getByText(/return to your signup tab/).waitFor()
    assert.equal(page.url(), site.href)
    assert.deepEqual(problems, [])
    assert.equal(loaded.some(path => /\/(firestore|Reports|Training|PrivateApp)-.*\.js$/.test(path)), false,
      'Authenticated features should load after sign-in')
    assert.ok(loaded.some(path => /\/training-.*\.webp$/.test(path)), 'Optimized banner image')
    const helpLoaded = () => loaded.some(path => /\/HelpArticles-.*\.js$/.test(path))
    assert.equal(helpLoaded(),false,'The sign-in screen defers the help article index')
    await page.getByRole('button',{name:'Help',exact:true}).click()
    await page.getByRole('dialog',{name:'Help'}).getByText('Sign-in and verification',{exact:true}).waitFor()
    assert.equal(helpLoaded(),true,'Help articles load on demand under the Pages path')
    // Exercise the production handler at the Pages subdirectory. Intercept
    // every navigation before it leaves this test browser.
    const handler = 'https://primochart-7e085.firebaseapp.com/__/auth/action'
    await page.route(handler+'**',route=>route.fulfill({contentType:'text/plain',body:'Firebase handler'}))
    for (const mode of ['resetPassword','verifyAndChangeEmail','recoverEmail','revertSecondFactorAddition']) {
      const params = new URLSearchParams({mode, oobCode:'test-code', apiKey:'foreign-key', lang:'en',
        continueUrl:'https://example.invalid/', authDomain:'example.invalid'})
      await page.goto(site.href+'?'+params)
      await page.waitForURL(handler+'**')
      const destination = new URL(page.url())
      assert.equal(destination.searchParams.get('mode'),mode)
      assert.equal(destination.searchParams.get('oobCode'),'test-code')
      assert.equal(destination.searchParams.get('lang'),'en')
      assert.ok(destination.searchParams.get('apiKey'))
      assert.equal(destination.href.includes('foreign-key'),false)
      assert.equal(destination.href.includes('example.invalid'),false)
    }
    await page.goto(site.href+'?mode=verifyEmail&oobCode=a&oobCode=b')
    await page.getByText(/invalid, expired/).waitFor()
    assert.equal(page.url(),site.href)
    assert.deepEqual(problems, [])
  } finally {
    await browser.close()
  }
})
