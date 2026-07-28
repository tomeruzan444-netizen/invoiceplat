/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // בדיקת קישורים בזמן קומפילציה: href לנתיב שאינו קיים נכשל בבנייה
  typedRoutes: true,
}

export default nextConfig
