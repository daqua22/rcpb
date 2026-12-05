import type { APIRoute, GetStaticPaths } from "astro";
import { documentDownloads, repositoryBytes } from "../../lib/repository";
export const getStaticPaths: GetStaticPaths = () =>
  documentDownloads.map(([name, source]) => ({
    params: { path: name },
    props: { name, source },
  }));
export const GET: APIRoute = ({ props }) => {
  const name = props.name as string,
    source = props.source as string;
  const type = name.endsWith(".rcpb")
    ? "application/octet-stream"
    : name.endsWith(".tgz")
      ? "application/gzip"
      : "text/plain; charset=utf-8";
  const bytes = repositoryBytes(source);
  return new Response(Uint8Array.from(bytes).buffer, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${name.split("/").pop()}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
};
