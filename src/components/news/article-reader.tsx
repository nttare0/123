import * as React from "react"
import { ArrowUpRight, Newspaper } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { loadArticle, type ArticleContent } from "@/lib/article"
import type { Headline } from "@/lib/news"

interface ReaderState {
  status: "loading" | "ready" | "failed"
  article: ArticleContent | null
}

/**
 * The in-app article reader: the full story, without leaving Vunta. The
 * publisher's words, the publisher's name, and a clear path to the source
 * are always on screen — when a page cannot be read, the reader says so and
 * points to the original instead.
 */
export function ArticleReader({ item, onClose }: { item: Headline | null; onClose: () => void }) {
  const [state, setState] = React.useState<ReaderState>({ status: "loading", article: null })

  React.useEffect(() => {
    if (!item) return
    let active = true
    setState({ status: "loading", article: null })
    loadArticle(item.url)
      .then((article) => {
        if (active) setState({ status: "ready", article })
      })
      .catch(() => {
        if (active) setState({ status: "failed", article: null })
      })
    return () => {
      active = false
    }
  }, [item])

  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto p-0">
        {item ? (
          <>
            <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-background/95 px-5 py-3 backdrop-blur">
              <Newspaper className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                {item.domain}
                {item.seenAt ? ` · ${new Date(item.seenAt).toLocaleDateString()}` : ""}
              </span>
              <Button variant="outline" size="sm" asChild className="h-7 gap-1 text-xs">
                <a href={item.url} target="_blank" rel="noreferrer noopener">
                  Original <ArrowUpRight className="size-3" />
                </a>
              </Button>
            </div>

            <article className="px-5 py-5">
              {state.status === "loading" ? (
                <div className="space-y-3">
                  <Skeleton className="h-7 w-11/12" />
                  <Skeleton className="h-7 w-3/5" />
                  <Skeleton className="aspect-video w-full rounded-xl" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-4/5" />
                </div>
              ) : state.status === "failed" || !state.article ? (
                <div className="space-y-3 py-4 text-center">
                  <DialogTitle className="text-lg font-semibold">{item.title}</DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    This page could not be read in Vunta&apos;s reader. The story is one click away at{" "}
                    {item.domain}.
                  </DialogDescription>
                  {item.image ? (
                    <img src={item.image} alt="" className="mx-auto aspect-video w-full rounded-xl object-cover" />
                  ) : null}
                  <Button asChild className="gap-1.5">
                    <a href={item.url} target="_blank" rel="noreferrer noopener">
                      Read the full article at {item.domain} <ArrowUpRight className="size-4" />
                    </a>
                  </Button>
                </div>
              ) : (
                <>
                  {state.article.image ? (
                    <img
                      src={state.article.image}
                      alt=""
                      className="mb-4 aspect-video w-full rounded-xl bg-muted object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = "none"
                      }}
                    />
                  ) : null}
                  <DialogTitle className="text-xl font-bold leading-snug tracking-tight">
                    {state.article.title || item.title}
                  </DialogTitle>
                  {state.article.byline ? (
                    <p className="mt-1.5 text-xs text-muted-foreground">{state.article.byline}</p>
                  ) : null}
                  <div
                    className="article-body mt-4 space-y-4 text-[0.9375rem] leading-relaxed text-foreground/90 [&_a]:underline [&_a]:underline-offset-2 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-5 [&_h3]:font-semibold [&_img]:my-3 [&_img]:rounded-lg [&_li]:ml-5 [&_li]:list-disc [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_blockquote]:italic [&_figcaption]:mt-1 [&_figcaption]:text-xs [&_figcaption]:text-muted-foreground"
                    dangerouslySetInnerHTML={{ __html: state.article.bodyHtml }}
                  />
                  <footer className="mt-6 border-t pt-3 text-xs text-muted-foreground">
                    Published by {item.domain} — these are the publisher&apos;s own words, shown in
                    Vunta&apos;s reader.{" "}
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="underline underline-offset-2"
                    >
                      Read at the source
                    </a>
                  </footer>
                </>
              )}
            </article>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
