import { dangerouslyDeleteByTag } from '@vercel/functions';
import { blobStorage } from '../server/blobStorage.ts';
import { handleGraphsRequest } from '../server/graphsApi.ts';

// Connecting a Blob store to the project adds one of these. A fork without a store answers 503.
const hasStore = Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

// Production, preview and development deployments keep their graphs apart
const storage = hasStore ? blobStorage(`shared-graphs/${process.env.VERCEL_ENV ?? 'development'}`) : null;

/** The one function for shared graphs. vercel.json sends `/api/graphs/<id>` here too. */
export default {
  fetch(request: Request): Promise<Response> {
    return handleGraphsRequest(request, {
      storage,
      ownerKey: process.env.SHARED_GRAPHS_OWNER_KEY,
      // invalidateByTag would serve the deleted graph once more, while the CDN fetched it again
      purgeCache: (tag) => dangerouslyDeleteByTag(tag, { revalidationDeadlineSeconds: 0 }),
    });
  },
};
