import { Suspense } from "react";
import { data, Link, useLocation } from "react-router";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from "fumadocs-ui/layouts/docs/page";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import browserCollections from "collections/browser";
import { source } from "@/lib/source";
import { useFumadocsLoader } from "fumadocs-core/source/client";
import type { Node as PageTreeNode, Root as PageTreeRoot } from "fumadocs-core/page-tree";

import { useMDXComponents } from "@/components/mdx";
import { baseOptions } from "@/lib/layout.shared";
import { PageActionsContext, usePageActions } from "@/lib/page-actions-context";

import type { Route } from "./+types/docs";

function PageActions() {
  const { markdownUrl, githubUrl } = usePageActions();

  return (
    <div className="flex flex-row gap-2 items-center border-b pt-0 pb-4">
      <MarkdownCopyButton markdownUrl={markdownUrl} />
      <ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={githubUrl}>
        Open in…
      </ViewOptionsPopover>
    </div>
  );
}

function pageTreeUrl(node: PageTreeNode): string | undefined {
  if (node.type === "page") return node.url;
  if (node.type === "folder") {
    const first = node.index ?? node.children[0];
    return first ? pageTreeUrl(first) : undefined;
  }
  return undefined;
}

function NotFoundPage({ tree }: { tree: PageTreeRoot }) {
  const { pathname } = useLocation();
  const sections = tree.children.flatMap((node) => {
    const url = pageTreeUrl(node);
    return url ? [{ name: node.name, url }] : [];
  });

  return (
    <DocsPage toc={[]} footer={{ enabled: false }} breadcrumb={{ enabled: false }}>
      <title>Page not found · Streamflow JS SDK</title>
      <DocsTitle>Page not found</DocsTitle>
      <DocsBody>
        <p>
          The page <code>{pathname}</code> could not be found.
        </p>
        <p>
          Head to <Link to="/docs/getting-started">Get started</Link> or <Link to="/">Home</Link>, or use the search
          button in the header.
        </p>
        <h2>Browse the docs</h2>
        <ul>
          {sections.map((section) => (
            <li key={section.url}>
              <Link to={section.url}>{section.name}</Link>
            </li>
          ))}
        </ul>
      </DocsBody>
    </DocsPage>
  );
}

export async function loader({ params }: Route.LoaderArgs) {
  const slugs = params["*"].split("/").filter((v: string) => v.length > 0);
  const page = source.getPage(slugs);
  if (!page)
    return data(
      {
        notFound: true as const,
        pageTree: await source.serializePageTree(source.getPageTree()),
      },
      { status: 404 },
    );

  const markdownUrl = `/docs/${slugs.join("/")}.mdx`;
  const githubUrl = `https://github.com/streamflow-finance/js-sdk/blob/master/packages/docs/content/docs/${page.path}`;

  return {
    notFound: false as const,
    path: page.path,
    pageTree: await source.serializePageTree(source.getPageTree()),
    markdownUrl,
    githubUrl,
  };
}

const clientLoader = browserCollections.docs.createClientLoader({
  component({ toc, frontmatter, default: Mdx }) {
    return (
      <DocsPage toc={toc}>
        <title>{`${frontmatter.title} · Streamflow JS SDK`}</title>
        <meta name="description" content={frontmatter.description} />
        <DocsTitle>{frontmatter.title}</DocsTitle>
        <DocsDescription className="mb-0">{frontmatter.description}</DocsDescription>
        <PageActions />
        <DocsBody>
          <Mdx components={useMDXComponents()} />
        </DocsBody>
      </DocsPage>
    );
  },
});

export default function Page({ loaderData }: Route.ComponentProps) {
  const loaded = useFumadocsLoader(loaderData);

  if (loaded.notFound) {
    return (
      <DocsLayout {...baseOptions()} tree={loaded.pageTree}>
        <NotFoundPage tree={loaded.pageTree} />
      </DocsLayout>
    );
  }

  const { path, pageTree, markdownUrl, githubUrl } = loaded;

  return (
    <DocsLayout {...baseOptions()} tree={pageTree}>
      <PageActionsContext.Provider value={{ markdownUrl, githubUrl }}>
        <Suspense>{clientLoader.useContent(path)}</Suspense>
      </PageActionsContext.Provider>
    </DocsLayout>
  );
}
