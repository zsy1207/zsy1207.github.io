interface NavItem {
  title: {
    en: string
    zh: string
  }
  href: string
}

export const NAV_ITEMS: NavItem[] = [
  { title: { en: "Home", zh: "首页" }, href: "/" },
  { title: { en: "Resume", zh: "简历" }, href: "/resume" },
  { title: { en: "Publications", zh: "出版物" }, href: "/publications" },
  { title: { en: "Blogs", zh: "博客" }, href: "/blogs" },
  { title: { en: "Projects", zh: "项目" }, href: "/projects" },
  { title: { en: "Timeline", zh: "时间线" }, href: "/news" },
]

/** Canonical, indexable static routes for navigation and sitemap generation (excludes non-canonical landing routes like /research). */
export const CANONICAL_STATIC_ROUTES: readonly string[] = NAV_ITEMS.map((item) => item.href)

