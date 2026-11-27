import "./lib/error-capture";
import { authorize } from "./lib/auth.server";
import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { apiResponse } from "./mysql-api";
import { databaseFailure } from "./lib/database-health.server";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};
let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  serverEntryPromise ??= import("@tanstack/react-start/server-entry").then(
    (module) => (module.default ?? module) as ServerEntry,
  );
  return serverEntryPromise;
}

function isH3SwallowedErrorBody(body: string) {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

async function normalizeCatastrophicSsrResponse(response: Response) {
  if (
    response.status < 500 ||
    !(response.headers.get("content-type") ?? "").includes("application/json")
  )
    return response;
  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;
  console.error(consumeLastCapturedError() ?? new Error(`SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const auth = await authorize(request);
      if (auth) return auth;
      const api = await apiResponse(request);
      if (api) return api;
      return await normalizeCatastrophicSsrResponse(
        await (await getServerEntry()).fetch(request, env, ctx),
      );
    } catch (error) {
      console.error(error);
      if (new URL(request.url).pathname.startsWith("/api/")) {
        // A unique-constraint violation is a client-data problem, not a server
        // failure: report it as 409 so import UIs can surface a usable message.
        if ((error as { code?: string } | null)?.code === "ER_DUP_ENTRY") {
          return Response.json(
            {
              error: `Duplicate value rejected by MySQL: ${(error as { message?: string }).message ?? "unique constraint"}`,
            },
            { status: 409 },
          );
        }
        const failure = databaseFailure(error);
        return Response.json(failure, {
          status: failure.code === "MYSQL_ERROR" ? 500 : 503,
          headers: { "cache-control": "no-store" },
        });
      }
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
