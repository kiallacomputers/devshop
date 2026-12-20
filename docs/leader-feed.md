# Leader warehouse sync in DevKC

Use a SuperAdmin account at /admin/products/supplier-sync. In Leader Data Feed Centre choose the uncompressed CSV with heading and long description. Save its HTTPS link privately as LEADER_FEED_URL in the DevKC Netlify Functions environment. Redeploy and use Test Connection before syncing. Verify the reported match count and confirm dealer prices exclude GST. Do not use an advertised systems price list or session cookie.

Test Connection reads the current feed without writes. Sync stock updates five Leader warehouses for active primary links, using variant codes for variations. Unmatched and ambiguous targets are skipped. The whole transaction rolls back below 80% coverage or with zero total stock. Bad prices and malformed quantities stop the feed. No products are created or deactivated. No local stock or retail prices are changed during sync.

Review the latest successful run before approving price changes. Approvals update cost and recalculate selling price using standard markup plus product adjustments, GST and whole-dollar rounding. Skips last one run. A newer successful run supersedes previous pending changes.

After verifying a real feed, enable LEADER_SYNC_ENABLED=true in Functions and redeploy to schedule a daily run at 19:00 UTC. The scheduled function is pinned to the sandbox database and also requires SUPABASE_URL and SUPABASE_SECRET_KEY. Remove the flag and redeploy to pause. Failed runs appear in history when the database is reachable.

Run node tests/leader-feed.mjs for parser and connection checks.
