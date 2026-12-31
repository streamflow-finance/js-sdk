import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";
import { RootProvider } from "fumadocs-ui/provider/react-router";
import { ReactRouterProvider } from "fumadocs-core/framework/react-router";
import { rewritePath } from "fumadocs-core/negotiation";
import "./app.css";
import type { Route } from "./+types/root";
import type { ReactNode } from "react";

// LLMs middleware: rewrite /docs/{path}.mdx → /llms.mdx/docs/{path}
const { rewrite: rewriteLLM } = rewritePath("/docs{/*path}.mdx", "/llms.mdx/docs{/*path}");

const serverMiddleware: Route.MiddlewareFunction = async ({ request }, next) => {
  const url = new URL(request.url);
  const path = rewriteLLM(url.pathname);
  if (path) {
    // Only ever redirect within this site
    const target = new URL(path, url.origin);
    if (target.origin === url.origin) return Response.redirect(target);
  }

  return next();
};

export const middleware = [serverMiddleware];

export default function App() {
  return <Outlet />;
}

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" type="image/png" href="/favicon.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <Meta />
        <Links />
      </head>
      <body className="flex flex-col min-h-screen">
        <ReactRouterProvider>
          <RootProvider theme={{ defaultTheme: "dark" }}>{children}</RootProvider>
        </ReactRouterProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}
