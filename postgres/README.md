# PostgreSQL setup

The local project database is initialized in `data/postgres` and listens on `127.0.0.1:5433`. Its connection URL is in `.env` and the admin password is in the ignored local file `data/postgres-password.txt`.

After a reboot, start it with `powershell -ExecutionPolicy Bypass -File postgres/start.ps1`, then run `npm run dev`.

In pgAdmin, register a server using host `127.0.0.1`, port `5433`, maintenance database `postgres`, and username `finance_admin`. Copy the password from `data/postgres-password.txt` into pgAdmin's password field.

To copy existing data, set `SOURCE_DATABASE_URL` to a direct PostgreSQL connection to the old database and run `node postgres/import-data.mjs`. The source connection must be able to read `auth.users` and public finance tables. This imports user IDs, password hashes, and financial rows. Document metadata is imported, but document file bytes must be exported separately into `data/uploads/<user-id>/` using the stored `documents.file_url` paths.

Keep both databases until the imported row counts and account balances have been checked. The import script does not delete source data.
