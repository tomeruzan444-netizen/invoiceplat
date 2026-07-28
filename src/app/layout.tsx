import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'קבלות',
  description: 'הפקת קבלות וחשבוניות בשניות, ושליחה בוואטסאפ ובמייל',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#2555db',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Assistant:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:right-4 focus:top-4
                     focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2
                     focus:shadow-lg"
        >
          דילוג לתוכן הראשי
        </a>
        {children}
      </body>
    </html>
  )
}
