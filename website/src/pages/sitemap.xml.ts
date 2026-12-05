import type { APIRoute } from "astro";
import { guides } from "../lib/docs";
export const GET: APIRoute = () =>
  new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${["/", "/viewer/", "/editor/", "/examples/", "/docs/", "/docs/specification/", ...guides.map((g) => `/docs/${g.slug}/`)].map((route) => `<url><loc>https://rcpb.kozar.dev${route}</loc></url>`).join("")}</urlset>`,
    { headers: { "Content-Type": "application/xml" } },
  );
