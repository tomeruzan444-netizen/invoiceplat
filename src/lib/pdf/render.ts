import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import puppeteer, { type Browser } from 'puppeteer-core'
import { renderDocumentHtml, type PrintableDocument } from './template'

/**
 * הפקת PDF דרך דפדפן אמיתי.
 *
 * ספריות PDF טהורות (pdfkit, @react-pdf) מטפלות בעברית חלקית בלבד:
 * סדר התווים מתהפך בערבוב עברית-מספרים, ואין תמיכה אמיתית ב-RTL
 * בתוך טבלאות. Chrome פותר את שניהם, כי זה בדיוק מה שהוא עושה
 * ממילא בכל דף.
 */

const LOCAL_CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]

function findLocalChrome(): string | null {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH
  }
  return LOCAL_CHROME.find((p) => existsSync(p)) ?? null
}

async function launch(): Promise<Browser> {
  const local = findLocalChrome()

  if (local) {
    return puppeteer.launch({
      executablePath: local,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    })
  }

  // סביבת serverless: chromium ארוז, בלי פונטים מערכתיים.
  const chromium = (await import('@sparticuz/chromium')).default
  return puppeteer.launch({
    executablePath: await chromium.executablePath(),
    args: chromium.args,
    headless: true,
  })
}

/**
 * פונט עברי מוטמע.
 *
 * בסביבת serverless אין פונטים מותקנים כלל, והעברית תרונדר כריבועים.
 * לכן הפונט נטען מהקובץ ומוזרק ל-CSS כ-base64. מקומית, אם אין קובץ,
 * Chrome נופל לפונט מערכתי שתומך בעברית וזה תקין לפיתוח.
 */
let cachedFontCss: string | null = null

async function loadFontCss(): Promise<string> {
  if (cachedFontCss !== null) return cachedFontCss

  const fontPath = path.join(process.cwd(), 'public', 'fonts', 'hebrew.ttf')
  if (!existsSync(fontPath)) {
    if (!findLocalChrome()) {
      console.warn(
        '[pdf] אין public/fonts/hebrew.ttf — בסביבת serverless העברית לא תרונדר'
      )
    }
    cachedFontCss = ''
    return cachedFontCss
  }

  const base64 = (await readFile(fontPath)).toString('base64')
  cachedFontCss = `@font-face {
    font-family: 'DocFont';
    src: url(data:font/truetype;charset=utf-8;base64,${base64}) format('truetype');
    font-weight: 400 800;
    font-display: block;
  }`
  return cachedFontCss
}

export async function renderDocumentPdf(
  doc: PrintableDocument,
  opts: { isCopy?: boolean } = {}
): Promise<Buffer> {
  const [fontCss, browser] = await Promise.all([loadFontCss(), launch()])

  try {
    const page = await browser.newPage()
    const html = renderDocumentHtml(doc, { fontCss, isCopy: opts.isCopy })

    // networkidle0 היה תוקע: אין קריאות רשת כלל, הכל מוטמע.
    await page.setContent(html, { waitUntil: 'domcontentloaded' })
    await page.evaluateHandle('document.fonts.ready')

    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    })

    return Buffer.from(pdf)
  } finally {
    await browser.close()
  }
}
