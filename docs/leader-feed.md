# DevKC catalogue

Supplier imports now belong in Accounting. The store uses pg_cron once a day at 19:00 UTC. Review Products → Accounting Sync. A successful run per Sydney date is idempotent. There is no inbound catalogue sync in Accounting.

The endpoint is specific to Accounting development. Provision the Accounting publishable key in Vault as accounting_dev_public_key. Provision the reader fingerprint in Accounting using the digest of the generated Vault secret. Never store the reader token in the repository or logs.

Existing product IDs and codes must agree. New sale items require explicit publication. The shop retains existing URLs, photos and rich product detail. The first run records existing titles and blurbs as a baseline. Future title and blurb changes, prices and tracked stock are pulled. If shop stock changed independently, review both balances before reconciling. Missing and inactive products are never removed. Unmatched variants are skipped.
