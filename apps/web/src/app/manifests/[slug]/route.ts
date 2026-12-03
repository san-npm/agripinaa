import { connection } from 'next/server';

import { buildManifest, MANIFEST_SLUGS } from '@/lib/manifests';
import { runnerBase } from '@/lib/runner-url';

/**
 * Serves the agent manifests that on-chain ERC-8004 tokenURIs resolve to.
 * Those URIs are minted and permanent, so the paths (/manifests/<slug>.json)
 * never change and the bodies change only on purpose (the shared tests pin
 * them); only x402.endpoint is resolved per request, which is what lets a
 * rotated tunnel be picked up without a redeploy.
 */

/** Enumerates the served paths; each is still rendered per request, below. */
export function generateStaticParams() {
  return MANIFEST_SLUGS.map((slug) => ({ slug: `${slug}.json` }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await params;
  const name = slug.replace(/\.json$/, '');
  // Refuse an unknown slug before anything is resolved: runnerBase() spends a
  // credentialed KV command per call, and this path is open to anyone.
  if (!MANIFEST_SLUGS.includes(name)) return new Response('Not found', { status: 404 });
  // runnerBase() is deterministic with no KV configured, so without this the
  // build would prerender all four bodies and freeze the committed default
  // endpoint into static files, which is the redeploy-to-rotate problem this
  // route exists to remove. Resolve against the live request instead.
  await connection();
  const manifest = buildManifest(name, await runnerBase());
  if (!manifest) return new Response('Not found', { status: 404 });
  // The CDN keeps each body for an hour: an outside indexer polls all eight
  // every ~80 s, which a 60 s edge TTL turned into one function call per poll.
  return Response.json(manifest, {
    headers: { 'cache-control': 'public, max-age=60, s-maxage=3600' },
  });
}
