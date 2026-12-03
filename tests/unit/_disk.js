// Where a blob key's file is on the disk backend (services/blobstore.js), for tests that look at or plant files on the
// disk. The site itself reads and writes them only through the blobstore's async API (plan PR 2a).
import { diskBackend } from '../../server/services/blobstore.js';

export const onDisk = key => diskBackend().localPath(key);
