# Deploy on Vercel

1. Create a hosted PostgreSQL database that Vercel can reach. A local URL such as `localhost:5433` will not work from Vercel.
2. Apply `postgres/schema.sql` to a new database, then apply any later SQL migrations used by this project, including `postgres/document-files.sql`. For an existing database, apply only the migrations it has not received. Copy existing data separately if needed.
3. Import this repository into Vercel with the **Next.js** framework preset, root directory `.` and build command `npm run build`. Keep the default output settings.
4. The Prisma Postgres integration already provides `DATABASE_URL_POOLED` and `DATABASE_URL` for Production and Preview. The application prefers `DATABASE_URL_POOLED` and falls back to `DATABASE_URL`. Use the direct URL for one-time schema migrations. Redeploy after changing environment variables.
5. Open the deployed site and test login, a database backed page, and document upload/download.

Document bytes are stored in PostgreSQL because Vercel functions do not provide persistent project files. Uploads are limited to 4 MB to fit the function request limit. Existing files in local `data/uploads` must be migrated separately; their metadata alone does not copy the bytes.

Do not commit `.env` or place `DATABASE_URL` in a `NEXT_PUBLIC_` variable. The application reads it only on the server.
