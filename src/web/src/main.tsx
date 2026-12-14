import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { Card, WarnBadge } from "./components/ui";
import { api, ApiError } from "./lib/api";
import { currentToken } from "./lib/auth";
import { navigate, useLocation } from "./lib/router";
import type { Me, Storage } from "./lib/types";
import { Admin, needsYou, needsYouTitle } from "./pages/admin";
import { MyCopies } from "./pages/my-copies";

import "./index.css";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
      refetchOnWindowFocus: true,
    },
  },
});

const Tab = ({
  to,
  active,
  children,
}: {
  to: string;
  active: boolean;
  children: ReactNode;
}) => (
  <a
    href={`/server-copies${to}`}
    onClick={(e) => {
      e.preventDefault();
      navigate(to);
    }}
    aria-current={active ? "page" : undefined}
    className={`rounded-[7px] px-4 py-2 text-[13px] no-underline transition-colors ${
      active ? "text-fg bg-[#26262c] font-medium" : "text-muted hover:text-fg"
    }`}
  >
    {children}
  </a>
);

const Message = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <Card className="mx-auto mt-16 max-w-md text-center">
    <h1 className="m-0 text-lg font-semibold">{title}</h1>

    <p className="text-muted m-0 text-sm">{children}</p>

    <a href="/" className="text-sm">
      Back to TypeType
    </a>
  </Card>
);

const App = () => {
  const { path } = useLocation();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<Me>("/me"),
    enabled: Boolean(currentToken()),
  });

  // Admins see a "!" on the Admin tab from any page when something needs them.
  const storage = useQuery({
    queryKey: ["admin", "storage"],
    queryFn: () => api<Storage>("/admin/storage"),
    enabled: Boolean(me.data?.isAdmin),
    refetchInterval: 30_000,
  });

  if (
    !currentToken() ||
    (me.error instanceof ApiError && me.error.status === 401)
  ) {
    return (
      <Message title="Sign in first">
        Server copies use your TypeType account. Sign in to TypeType, then come
        back.
      </Message>
    );
  }

  if (me.isPending) return null;

  if (!me.data)
    return (
      <Message title="Server copies aren't answering">
        {me.error?.message ?? "Try again in a moment."}
      </Message>
    );

  const admin = path.startsWith("/admin");
  const playlist = /^\/playlists\/([^/]+)$/.exec(path)?.[1];

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-6 px-6 py-8 sm:px-12">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <a href="/" className="text-soft hover:text-fg text-xs no-underline">
            ← TypeType
          </a>

          <h1 className="m-0 mt-1 text-[28px] font-bold">
            {admin ? "Server copies · Admin" : "Server copies"}
          </h1>
        </div>

        {me.data.isAdmin && (
          <nav
            aria-label="Server copies"
            className="border-line bg-field flex gap-1 rounded-[10px] border p-1"
          >
            <Tab to="/" active={!admin}>
              Your copies
            </Tab>

            <Tab to="/admin" active={admin}>
              Admin
              {needsYou(storage.data) && (
                <WarnBadge title={needsYouTitle(storage.data)} />
              )}
            </Tab>
          </nav>
        )}
      </header>

      <div className="bg-line h-px" />

      {admin ? (
        me.data.isAdmin ? (
          <Admin section={path === "/admin/storage" ? "storage" : "settings"} />
        ) : (
          <Message title="Admins only">
            This page is for the server's admins.
          </Message>
        )
      ) : (
        <MyCopies
          me={me.data}
          focus={playlist ? decodeURIComponent(playlist) : undefined}
        />
      )}
    </div>
  );
};

const root = document.getElementById("root");

if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
}
