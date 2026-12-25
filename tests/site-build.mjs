import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'

// Serve only the compiled site at a project URL. Never contact production
// Firebase or GitHub from this test.
const root = new URL('../dist/', import.meta.url)
const site = new URL('http://127.0.0.1/primochart/')
const localChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

test('the release opens at the Pages subdirectory and installs with the correct icons, scope and launch URL', async () => {
  const scripts = (await readdir(new URL('assets/', root))).filter(file => file.endsWith('.js'))
  const setup = await readFile(new URL('shortcuts/setup.html', root), 'utf8')
  assert.match(setup, /Liftfolio%20Import%20Steps\.shortcut/)
  const shortcut = await readFile(new URL('shortcuts/Liftfolio%20Import%20Steps.shortcut', root))
  assert.equal(shortcut.subarray(0, 4).toString('ascii'), 'AEA1')
  const continueUrl = 'https://smsmith11.github.io/primochart/?verified=1'
  let includesContinueUrl = false
  for (const script of scripts) {
    const bundle = await readFile(new URL('assets/' + script, root), 'utf8')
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
    assert.match(await page.title(), /Liftfolio/)
    const manifestUrl = new URL(await page.locator('[rel=manifest]').getAttribute('href'), site)
    assert.equal(manifestUrl.href, new URL('manifest.webmanifest', site).href)
    const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'))
    assert.equal(manifest.name, 'Liftfolio')
    assert.equal(manifest.short_name, 'Liftfolio')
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
