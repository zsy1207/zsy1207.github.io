import type { LocalizedText } from "@/content/types"

export interface BlogPostManifestEntry {
  slug: string
  title: LocalizedText
}

export const CODEX_REMOTE_HPC_GUIDE_META = {
  slug: "codex-remote-guide",
  title: {
    en: "Codex APP Remote HPC Guide",
    zh: "Codex APP 远程连接HPC指南",
  },
} as const satisfies BlogPostManifestEntry

export const BLOG_POST_MANIFEST: readonly BlogPostManifestEntry[] = [
  CODEX_REMOTE_HPC_GUIDE_META,
]
