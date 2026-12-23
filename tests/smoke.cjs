const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { expect: baseExpect } = require('playwright/test')

// Network idle does not imply React has restored preferences or committed input updates.
const expect = baseExpect.configure({ timeout: 15000 })
const cpuThrottle = Number(process.env.SMOKE_CPU_THROTTLE || 1)
assert.ok(Number.isFinite(cpuThrottle) && cpuThrottle >= 1, 'SMOKE_CPU_THROTTLE must be a number >= 1')

const baseURL = process.env.HOMEPAGE_TEST_URL || 'http://127.0.0.1:3000'
const routes = [
  '/', '/resume', '/research', '/publications', '/blogs',
  '/blogs/codex-remote-guide', '/projects', '/news',
]
const passed = []

function pass(name) {
  passed.push(name)
  console.log(`PASS ${name}`)
}

function collectBrowserErrors(page, errors) {
  page.on('pageerror', (error) => {
    const detail = { url: page.url(), message: error.message, stack: error.stack }
    errors.push(detail)
    console.error('BROWSER ERROR', JSON.stringify(detail))
  })
}

async function newPage(owner, options) {
  const page = await owner.newPage(options)
  if (cpuThrottle > 1) {
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle })
  }
  return page
}

function languageControls(page) {
  const group = page.getByRole('group', { name: /^(Language|语言)$/ })
  return {
    group,
    en: group.getByRole('button', { name: 'EN', exact: true }),
    zh: group.getByRole('button', { name: '中文', exact: true }),
  }
}

async function sampleThemeMotion(page) {
  const control = page.getByRole('button', { name: /Toggle color theme|切换明暗主题/ })
  const previous = await control.getAttribute('aria-pressed')
  const expectedPressed = String(previous !== 'true')
  const target = previous === 'true' ? 24 : 0
  const samples = await control.evaluate((button, { expectedPressed, target }) => new Promise((resolve, reject) => {
    const thumb = button.querySelector('[aria-hidden="true"] > span')
    if (!thumb) {
      reject(new Error('Theme thumb missing'))
      return
    }
    const readX = () => new DOMMatrixReadOnly(getComputedStyle(thumb).transform).m41
    const recorded = [readX()]
    const start = performance.now()
    let settledAt = null

    button.click()

    function sample(now) {
      const x = readX()
      recorded.push(x)
      const activeTransformTransition = thumb.getAnimations().some(
        (animation) => animation.transitionProperty === 'transform' && animation.playState === 'running',
      )
      const pressedUpdated = button.getAttribute('aria-pressed') === expectedPressed
      const atTarget = Math.abs(x - target) < 0.01

      if (pressedUpdated && atTarget && !activeTransformTransition) {
        if (settledAt === null) settledAt = now
        if (now - settledAt >= 50) {
          resolve(recorded)
          return
        }
      } else {
        settledAt = null
      }

      if (now - start > 3000) {
        resolve(recorded)
        return
      }
      requestAnimationFrame(sample)
    }

    requestAnimationFrame(sample)
  }), { expectedPressed, target })
  await expect(control).toHaveAttribute('aria-pressed', expectedPressed)
  assert.ok(Math.abs(samples.at(-1) - target) < 0.01, `theme thumb settles at ${target}: ${JSON.stringify(samples)}`)
  return samples
}

async function assertNoNewMobileOverflow(page, route) {
  await page.evaluate(() => document.fonts.ready)
  const layout = await page.evaluate(() => ({
    viewport: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    overflowing: Array.from(document.querySelectorAll('body *')).flatMap((element) =>
      Array.from(element.getClientRects())
        .filter((rect) => rect.right > innerWidth + 1 || rect.left < -1)
        .map((rect) => ({ tag: element.tagName, href: element.getAttribute('href'), left: rect.left, right: rect.right }))),
  }))
  assert.ok(layout.scrollWidth <= layout.viewport + 1, `${route}: mobile overflow ${JSON.stringify(layout)}`)
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  })

  try {
    const page = await newPage(browser, { viewport: { width: 1440, height: 1000 } })
    const errors = []
    collectBrowserErrors(page, errors)

    for (const route of routes) {
      const response = await page.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
      assert.equal(response.status(), 200, `${route}: response status`)
      assert.equal(await page.locator('main').count(), 1, `${route}: main landmark`)
      assert.ok((await page.locator('main').innerText()).trim(), `${route}: page content`)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${route}: desktop overflow`)
      pass(`desktop ${route}`)
    }

    await page.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await page.keyboard.press('Tab')
    const skipLink = page.getByRole('link', { name: 'Skip to content', exact: true })
    await expect(skipLink).toBeFocused()
    await expect(skipLink).toBeInViewport()
    await page.keyboard.press('Enter')
    await expect(page.locator('#main-content')).toBeFocused()
    pass('first Tab reveals the skip link and Enter focuses main content')

    const lang = languageControls(page)
    await expect(lang.group).toHaveAttribute('aria-label', 'Language')
    await expect(lang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('link', { name: 'Shiyang Zhou — Home', exact: true })).toHaveCount(1)

    await lang.en.click()
    await expect(lang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'false')

    await lang.zh.click()
    await page.waitForFunction(() => localStorage.getItem('language') === 'zh')
    await expect(lang.group).toHaveAttribute('aria-label', '语言')
    await expect(lang.en).toHaveAttribute('aria-pressed', 'false')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('link', { name: 'Shiyang Zhou（周世扬） — 首页', exact: true })).toHaveCount(1)
    await expect(page.locator('main')).toContainText('我目前正在')
    const chineseContent = await page.locator('main').innerText()
    assert.match(chineseContent, /[\u4e00-\u9fff]/)
    await page.reload({ waitUntil: 'networkidle' })
    await expect.poll(() => page.locator('main').innerText()).toBe(chineseContent)
    await expect(lang.en).toHaveAttribute('aria-pressed', 'false')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'true')
    pass('language selection survives reload')

    await lang.en.click()
    await page.waitForFunction(() => localStorage.getItem('language') === 'en')
    await expect(lang.group).toHaveAttribute('aria-label', 'Language')
    await expect(lang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('main')).toContainText('I am currently pursuing')
    pass('language switches back to English')

    const themeControl = page.getByRole('button', { name: /Toggle color theme|切换明暗主题/ })
    assert.equal(await themeControl.evaluate((control) => control.tagName), 'BUTTON')
    const wasDark = await page.locator('html').evaluate((html) => html.classList.contains('dark'))
    await themeControl.click()
    await page.waitForFunction((previous) => document.documentElement.classList.contains('dark') !== previous, wasDark)
    await page.reload({ waitUntil: 'networkidle' })
    await expect.poll(() => page.locator('html').evaluate((html) => html.classList.contains('dark'))).toBe(!wasDark)
    pass('theme selection survives reload')
    await themeControl.focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction((expected) => document.documentElement.classList.contains('dark') === expected, wasDark)
    await page.keyboard.press('Space')
    await page.waitForFunction((expected) => document.documentElement.classList.contains('dark') === expected, !wasDark)
    pass('theme supports Enter and Space')

    for (const route of ['/blogs', '/projects']) {
      await page.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
      const search = page.locator('main input[type="search"]')
      const originalContent = await page.locator('main').innerText()
      await search.fill('zzznomatchzzzz')
      await expect.poll(() => page.locator('main').innerText()).not.toBe(originalContent)
      const emptyContent = await page.locator('main').innerText()
      assert.notEqual(emptyContent, originalContent, `${route}: search filters results`)
      assert.match(emptyContent, /no|没有|未找到/i, `${route}: empty state`)
      await search.fill('')
      await expect.poll(() => page.locator('main').innerText()).toBe(originalContent)
      pass(`${route} search and reset`)
    }

    const researchProject = page.locator('main a[href="https://github.com/zsy1207/atmospheric-science-research"]')
    await expect(researchProject).toBeVisible()
    const projectFilter = page.getByRole('button', { name: 'Userscript', exact: true })
    await projectFilter.focus()
    await page.keyboard.press('Enter')
    await expect(projectFilter).toHaveAttribute('aria-pressed', 'true')
    await expect(researchProject).toHaveCount(0)
    const allProjects = page.getByRole('button', { name: 'All', exact: true })
    await allProjects.focus()
    await page.keyboard.press('Space')
    await expect(allProjects).toHaveAttribute('aria-pressed', 'true')
    await expect(researchProject).toBeVisible()
    pass('project filters support Enter, Space, selected state, and reset')

    await page.goto(`${baseURL}/blogs`, { waitUntil: 'networkidle' })
    const blogFilter = page.getByRole('button', { name: 'Experience', exact: true })
    await blogFilter.focus()
    await page.keyboard.press('Enter')
    await expect(blogFilter).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'All', exact: true }).click()
    await expect(blogFilter).toHaveAttribute('aria-pressed', 'false')
    pass('blog filters support keyboard selection and reset')

    await page.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
    await expect(page.locator('article pre[role="region"]')).toHaveCount(0)
    const codeBlocks = page.locator('main pre')
    const codeBlockCount = await codeBlocks.count()
    assert.ok(codeBlockCount > 0, '/blogs/codex-remote-guide: code blocks present')
    const inspectCodeBlocks = () => codeBlocks.evaluateAll((elements) => elements.map((el) => {
      const labelledBy = el.getAttribute('aria-labelledby')
      const labelEl = labelledBy ? document.getElementById(labelledBy) : null
      return {
        role: el.getAttribute('role'),
        tabIndex: el.getAttribute('tabindex'),
        lang: el.getAttribute('lang'),
        ariaLabel: el.getAttribute('aria-label'),
        labelledBy,
        labelText: labelEl?.textContent ?? null,
        labelLang: labelEl?.getAttribute('lang') ?? null,
        labelHidden: labelEl?.hasAttribute('hidden') ?? false,
      }
    }))
    const enCodeBlocks = await inspectCodeBlocks()
    for (const block of enCodeBlocks) {
      assert.equal(block.role, 'group', `English code block role: ${JSON.stringify(block)}`)
      assert.equal(block.tabIndex, '0', `English code block tabIndex: ${JSON.stringify(block)}`)
      assert.equal(block.lang, null, `English code block should inherit article lang: ${JSON.stringify(block)}`)
      assert.equal(block.ariaLabel, null, `English code block uses aria-labelledby instead of aria-label: ${JSON.stringify(block)}`)
      assert.equal(block.labelLang, 'en', `English code block label lang: ${JSON.stringify(block)}`)
      assert.equal(block.labelHidden, true, `English code block label hidden: ${JSON.stringify(block)}`)
      assert.match(block.labelText ?? '', /^(?:.+ code block|Code block)$/, `English code block label: ${JSON.stringify(block)}`)
    }
    assert.ok((await page.getByRole('group', { name: 'powershell code block' }).count()) > 0, 'English powershell code block accessible name')
    assert.ok((await page.getByRole('group', { name: 'bash code block' }).count()) > 0, 'English bash code block accessible name')

    await lang.zh.click()
    await page.waitForFunction(() => localStorage.getItem('language') === 'zh')
    await expect(page.getByRole('group', { name: 'powershell 代码块' }).first()).toBeVisible()
    const zhCodeBlocks = await inspectCodeBlocks()
    for (const block of zhCodeBlocks) {
      assert.equal(block.role, 'group', `Chinese code block role: ${JSON.stringify(block)}`)
      assert.equal(block.tabIndex, '0', `Chinese code block tabIndex: ${JSON.stringify(block)}`)
      assert.equal(block.lang, null, `Chinese code block should inherit article lang: ${JSON.stringify(block)}`)
      assert.equal(block.labelLang, 'zh-CN', `Chinese code block label lang: ${JSON.stringify(block)}`)
      assert.equal(block.labelHidden, true, `Chinese code block label hidden: ${JSON.stringify(block)}`)
      assert.match(block.labelText ?? '', /^(?:.+ 代码块|代码块)$/, `Chinese code block label: ${JSON.stringify(block)}`)
    }
    assert.ok((await page.getByRole('group', { name: 'bash 代码块' }).count()) > 0, 'Chinese bash code block accessible name')

    await lang.en.click()
    await page.waitForFunction(() => localStorage.getItem('language') === 'en')
    await expect(page.getByRole('group', { name: 'powershell code block' }).first()).toBeVisible()
    pass('blog code blocks stay keyboard-focusable without creating region landmarks and preserve language boundaries')

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Open menu', exact: true }).click()
    await page.keyboard.press('Escape')
    const menuButton = page.getByRole('button', { name: 'Open menu', exact: true })
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    await expect(menuButton).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Close menu', exact: true })).toHaveAttribute('aria-expanded', 'true')
    pass('mobile menu supports Escape and keyboard reopening')
    await page.locator('header nav:visible a[href="/resume"]').click()
    await page.waitForURL('**/resume')
    await expect(page.getByRole('button', { name: 'Open menu', exact: true })).toHaveCount(1)
    pass('mobile menu closes after navigation')

    await menuButton.click()
    await page.locator('main h1').click()
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    pass('mobile menu closes on outside pointer interaction')

    await menuButton.click()
    await lang.zh.click()
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'true')
    await expect(lang.en).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('link', { name: '周世扬 — 首页', exact: true })).toHaveCount(1)
    await expect(page.getByRole('button', { name: '关闭菜单', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await page.getByRole('button', { name: '关闭菜单', exact: true }).click()
    await expect(page.getByRole('button', { name: '打开菜单', exact: true })).toHaveAttribute('aria-expanded', 'false')
    await page.getByRole('button', { name: '打开菜单', exact: true }).click()
    await expect(page.getByRole('button', { name: '关闭菜单', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await lang.en.click()
    await expect(lang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(lang.zh).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('button', { name: 'Close menu', exact: true })).toHaveAttribute('aria-expanded', 'true')
    pass('switching language keeps the surrounding navigation open and localizes the menu button label')

    await page.getByRole('button', { name: 'Close menu', exact: true }).click()
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#mobile-navigation'))), false)
    pass('closing navigation is removed from keyboard order immediately')

    await menuButton.click()
    await page.setViewportSize({ width: 1280, height: 900 })
    await expect(page.locator('button[aria-controls="mobile-navigation"]')).toHaveAttribute('aria-expanded', 'false')
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    pass('desktop breakpoint resets the mobile menu')

    await page.goto(`${baseURL}/blogs/codex-remote-guide`, { waitUntil: 'networkidle' })
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    const articleMeta = page.locator('article > p').first()
    assert.equal(await articleMeta.getAttribute('lang'), null)
    const articleBody = page.locator('article > div').first()
    await expect(articleBody).toHaveAttribute('lang', 'zh-CN')
    const copyButton = articleBody.locator('button[aria-label^="Copy "]').first()
    await expect(copyButton).toHaveAttribute('lang', 'en')
    await languageControls(page).zh.click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect.poll(() => articleBody.getAttribute('lang')).toBe(null)
    const zhCopyButton = articleBody.locator('button[aria-label^="复制 "]').first()
    await expect(zhCopyButton).toHaveAttribute('lang', 'zh-CN')
    pass('blog post content language boundary and code block copy button preserve WCAG 3.1.2 lang attributes')

    await page.goto(`${baseURL}/publications`, { waitUntil: 'networkidle' })
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    const citations = page.locator('main ol > li > span:nth-child(2)')
    const citationCount = await citations.count()
    assert.ok(citationCount > 0, 'publications page renders citations')
    for (let index = 0; index < citationCount; index += 1) {
      await expect(citations.nth(index)).toHaveAttribute('lang', 'en')
    }
    await languageControls(page).en.click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    for (let index = 0; index < citationCount; index += 1) {
      await expect.poll(() => citations.nth(index).getAttribute('lang')).toBe(null)
    }
    pass('publications citations toggle lang="en" only when active language is Chinese')

    for (const route of routes) {
      const response = await page.goto(`${baseURL}${route}`, { waitUntil: 'networkidle' })
      assert.equal(response.status(), 200)
      await assertNoNewMobileOverflow(page, route)
      pass(`mobile ${route}`)
    }

    await page.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'full')
    const motionContext = await browser.newContext({ colorScheme: 'light' })
    const motionPage = await newPage(motionContext)
    collectBrowserErrors(motionPage, errors)
    await motionPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await expect(motionPage.locator('html')).toHaveAttribute('data-motion', 'full')
    const animatedPositions = await sampleThemeMotion(motionPage)
    assert.ok(animatedPositions.some((position) => position > 0.01 && position < 23.99), `normal theme transition includes intermediate frames: ${JSON.stringify(animatedPositions)}`)
    pass('normal theme transition has real intermediate motion frames')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced')
    const motion = await page.evaluate(() => Array.from(document.querySelectorAll('body *')).map((element) => {
      const style = getComputedStyle(element)
      return { tag: element.tagName, animation: style.animationDuration, transition: style.transitionDuration }
    }).filter(({ animation, transition }) => [...animation.split(','), ...transition.split(',')].some((duration) => parseFloat(duration) > 0.0001)))
    assert.deepEqual(motion, [], 'reduced motion disables animated CSS transitions')
    await page.getByRole('button', { name: 'Open menu', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Close menu', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Escape')
    const previousTheme = await themeControl.getAttribute('aria-pressed')
    await themeControl.click()
    await expect(themeControl).toHaveAttribute('aria-pressed', String(previousTheme !== 'true'))
    await motionPage.emulateMedia({ reducedMotion: 'reduce' })
    await expect(motionPage.locator('html')).toHaveAttribute('data-motion', 'reduced')
    const reducedPositions = await sampleThemeMotion(motionPage)
    assert.ok(reducedPositions.every((position) => Math.abs(position) < 0.01 || Math.abs(position - 24) < 0.01), `reduced motion jumps directly to the final thumb position: ${JSON.stringify(reducedPositions)}`)
    pass('reduced motion responds live and preserves menu/theme interactions')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'full')
    await motionPage.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(motionPage.locator('html')).toHaveAttribute('data-motion', 'full')
    const restoredPositions = await sampleThemeMotion(motionPage)
    assert.ok(restoredPositions.some((position) => position > 0.01 && position < 23.99), `restored theme transition has intermediate frames: ${JSON.stringify(restoredPositions)}`)
    pass('normal motion can be restored without reload')
    await motionContext.close()

    const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    const touchPage = await newPage(touchContext)
    collectBrowserErrors(touchPage, errors)
    await touchPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    const touchLang = languageControls(touchPage)
    for (const [name, locator] of [
      ['Toggle color theme', touchPage.getByRole('button', { name: 'Toggle color theme', exact: true })],
      ['EN', touchLang.en],
      ['中文', touchLang.zh],
      ['Open menu', touchPage.getByRole('button', { name: 'Open menu', exact: true })],
    ]) {
      const bounds = await locator.boundingBox()
      assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44, `${name}: 44px touch target ${JSON.stringify(bounds)}`)
    }
    await assertNoNewMobileOverflow(touchPage, '/ (touch)')
    pass('mobile header controls provide at least 44px touch targets')
    await touchContext.close()

    const initialThemeContext = await browser.newContext({ colorScheme: 'light' })
    await initialThemeContext.addInitScript(() => localStorage.setItem('theme', 'dark'))
    const initialThemePage = await newPage(initialThemeContext)
    // Keep the inline theme bootstrap but prevent React from restoring preferences.
    // This verifies the saved theme applies independently of hydration.
    await initialThemePage.route(/\/_next\/.*\.js(?:\?.*)?$/, (route) => route.abort())
    await initialThemePage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await expect(initialThemePage.locator('html')).toHaveClass(/dark/)
    const background = await initialThemePage.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor)
    const channels = background.match(/[\d.]+/g).slice(0, 3).map(Number)
    assert.ok(channels.every((channel) => channel < 40), `saved dark theme before hydration: ${background}`)
    pass('saved dark theme is applied before the client bundle loads')
    await initialThemeContext.close()

    const pdf = await page.request.get(`${baseURL}/${encodeURIComponent('周世扬_复旦大学_简历.pdf')}`)
    assert.equal(pdf.status(), 200)
    assert.equal((await pdf.body()).subarray(0, 4).toString(), '%PDF')
    pass('resume PDF download')

    const resumeContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    const resumePage = await newPage(resumeContext)
    collectBrowserErrors(resumePage, errors)
    const resume404s = []
    resumePage.on('response', (res) => {
      if (res.status() === 404) resume404s.push(res.url())
    })
    const directResume = await resumePage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
    assert.equal(directResume.status(), 200)
    assert.deepEqual(resume404s, [], 'direct /resume load should emit zero 404 responses')

    await resumePage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await resumePage.locator('header nav:visible a[href="/resume"]').click()
    await resumePage.waitForURL('**/resume')
    await resumePage.waitForLoadState('networkidle')
    assert.deepEqual(resume404s, [], 'client-side navigation to /resume should emit zero 404 responses')

    const downloadLink = resumePage.locator('main a[download]')
    await expect(downloadLink).toHaveAttribute('href', '/周世扬_复旦大学_简历.pdf')
    const [download] = await Promise.all([
      resumePage.waitForEvent('download'),
      downloadLink.click(),
    ])
    assert.equal(download.url(), `${baseURL}/${encodeURIComponent('周世扬_复旦大学_简历.pdf')}`)
    assert.equal(await download.failure(), null)
    assert.deepEqual(resume404s, [], 'clicking resume download should emit zero 404 responses')
    pass('resume page emits zero 404s and triggers native PDF download')
    await resumeContext.close()

    const missing = await page.goto(`${baseURL}/blogs/does-not-exist`, { waitUntil: 'networkidle' })
    assert.equal(missing.status(), 404)
    pass('unknown article returns 404')

    const blockedStorage = await browser.newContext({ colorScheme: 'light' })
    await blockedStorage.addInitScript(() => {
      for (const method of ['getItem', 'setItem']) {
        Object.defineProperty(Storage.prototype, method, {
          value() { throw new DOMException('Storage is disabled', 'SecurityError') },
        })
      }
    })
    const blockedPage = await newPage(blockedStorage)
    collectBrowserErrors(blockedPage, errors)
    await blockedPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    const blockedLang = languageControls(blockedPage)
    await blockedLang.zh.click()
    await expect(blockedLang.zh).toHaveAttribute('aria-pressed', 'true')
    await expect(blockedLang.en).toHaveAttribute('aria-pressed', 'false')
    await blockedPage.getByRole('button', { name: /Toggle color theme|切换明暗主题/ }).click()
    await blockedPage.waitForFunction(() => document.documentElement.classList.contains('dark'))
    pass('language and theme work when browser storage is disabled')
    await blockedStorage.close()

    const invalidStorage = await browser.newContext({ colorScheme: 'dark' })
    await invalidStorage.addInitScript(() => {
      localStorage.setItem('language', 'invalid-language')
      localStorage.setItem('theme', 'invalid-theme')
    })
    const invalidPage = await newPage(invalidStorage)
    collectBrowserErrors(invalidPage, errors)
    await invalidPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    const invalidLang = languageControls(invalidPage)
    await expect(invalidLang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(invalidLang.zh).toHaveAttribute('aria-pressed', 'false')
    await expect(invalidPage.locator('main')).toContainText('I am currently pursuing')
    await expect.poll(() => invalidPage.locator('html').evaluate((html) => html.classList.contains('dark'))).toBe(true)
    pass('invalid saved values fall back to English and system theme')
    await invalidStorage.close()

    const sharedStorage = await browser.newContext({ colorScheme: 'light' })
    const firstTab = await newPage(sharedStorage)
    const secondTab = await newPage(sharedStorage)
    for (const tab of [firstTab, secondTab]) {
      collectBrowserErrors(tab, errors)
      await tab.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    }
    const firstLang = languageControls(firstTab)
    const secondLang = languageControls(secondTab)
    await firstLang.zh.click()
    await expect(secondLang.zh).toHaveAttribute('aria-pressed', 'true')
    await expect(secondLang.en).toHaveAttribute('aria-pressed', 'false')
    await firstTab.getByRole('button', { name: /Toggle color theme|切换明暗主题/ }).click()
    await secondTab.waitForFunction(() => document.documentElement.classList.contains('dark'))
    await firstTab.evaluate(() => localStorage.clear())
    await expect(secondLang.en).toHaveAttribute('aria-pressed', 'true')
    await expect(secondLang.zh).toHaveAttribute('aria-pressed', 'false')
    await secondTab.waitForFunction(() => !document.documentElement.classList.contains('dark'))
    pass('preferences synchronize across tabs, including storage clearing')
    await sharedStorage.close()

    async function assertKeyboardFocusOutline(targetPage, locator, label) {
      await targetPage.keyboard.press('Tab')
      await locator.focus()
      const style = await locator.evaluate((element) => {
        const computed = getComputedStyle(element)
        return {
          focusVisible: element.matches(':focus-visible'),
          outlineStyle: computed.outlineStyle,
          outlineWidth: computed.outlineWidth,
          outlineOffset: computed.outlineOffset,
          outlineColor: computed.outlineColor,
        }
      })
      assert.equal(style.focusVisible, true, `${label}: matches :focus-visible on keyboard focus`)
      assert.equal(style.outlineStyle, 'solid', `${label}: solid focus outline`)
      assert.equal(style.outlineWidth, '2px', `${label}: 2px focus outline`)
      assert.equal(style.outlineOffset, '3px', `${label}: 3px outline offset`)
      return style
    }

    for (const colorScheme of ['light', 'dark']) {
      const focusContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme })
      const focusPage = await newPage(focusContext)
      collectBrowserErrors(focusPage, errors)
      await focusPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
      const themeBtn = focusPage.getByRole('button', { name: /Toggle color theme|切换明暗主题/ })
      const focusLang = languageControls(focusPage)
      // Pointer click on an unfocused button should not activate :focus-visible
      await focusLang.zh.click()
      await expect(focusLang.zh).toHaveAttribute('aria-pressed', 'true')
      const langAfterClick = await focusLang.zh.evaluate((el) => ({
        focusVisible: el.matches(':focus-visible'),
        outlineStyle: getComputedStyle(el).outlineStyle,
      }))
      assert.equal(langAfterClick.focusVisible, false, `${colorScheme} LanguageSwitcher: pointer click does not trigger :focus-visible`)
      assert.equal(langAfterClick.outlineStyle, 'none', `${colorScheme} LanguageSwitcher: no outline on pointer click`)
      await assertKeyboardFocusOutline(focusPage, themeBtn, `${colorScheme} ThemeToggle`)
      await assertKeyboardFocusOutline(focusPage, focusLang.en, `${colorScheme} LanguageSwitcher EN`)
      await assertKeyboardFocusOutline(focusPage, focusLang.zh, `${colorScheme} LanguageSwitcher ZH`)

      await focusPage.goto(`${baseURL}/blogs`, { waitUntil: 'networkidle' })
      await assertKeyboardFocusOutline(focusPage, focusPage.locator('main input[type="search"]'), `${colorScheme} Input`)

      await focusPage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
      await assertKeyboardFocusOutline(focusPage, focusPage.locator('main a[download]'), `${colorScheme} Button`)
      await focusContext.close()
    }
    pass('Button, Input, ThemeToggle, and LanguageSwitcher use 2px solid 3px-offset .focus-ring in light and dark modes')

    const forcedColorsContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, forcedColors: 'active' })
    const forcedColorsPage = await newPage(forcedColorsContext)
    collectBrowserErrors(forcedColorsPage, errors)
    await forcedColorsPage.goto(`${baseURL}/`, { waitUntil: 'networkidle' })
    await assertKeyboardFocusOutline(forcedColorsPage, forcedColorsPage.getByRole('button', { name: /Toggle color theme|切换明暗主题/ }), 'forced-colors ThemeToggle')
    const forcedLang = languageControls(forcedColorsPage)
    await assertKeyboardFocusOutline(forcedColorsPage, forcedLang.en, 'forced-colors LanguageSwitcher EN')
    await assertKeyboardFocusOutline(forcedColorsPage, forcedLang.zh, 'forced-colors LanguageSwitcher ZH')
    await forcedColorsPage.goto(`${baseURL}/blogs`, { waitUntil: 'networkidle' })
    await assertKeyboardFocusOutline(forcedColorsPage, forcedColorsPage.locator('main input[type="search"]'), 'forced-colors Input')
    await forcedColorsPage.goto(`${baseURL}/resume`, { waitUntil: 'networkidle' })
    await assertKeyboardFocusOutline(forcedColorsPage, forcedColorsPage.locator('main a[download]'), 'forced-colors Button')
    await forcedColorsContext.close()
    pass('primitives preserve visible CSS focus outline in forced-colors mode')

    assert.deepEqual(errors, [], 'uncaught browser errors')
    pass('no uncaught browser errors')
    console.log(`${passed.length} browser checks passed against ${baseURL}`)
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const message = `${error.message} (last passed: ${passed.at(-1) || 'none'})`
      .replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
    console.error(`::error title=Browser regression failure::${message}`)
  }
  console.error(error)
  process.exitCode = 1
})
