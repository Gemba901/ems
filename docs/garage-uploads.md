# Private uploads on Garage (VPS)

## Why

Uploads stopped working when we moved off AWS. The API still pointed at the
AWS S3 bucket, and the AWS account is suspended. Every upload request first
checks that the bucket is private. That check could not reach AWS, so the API
answered every `POST /uploads/presigned-url` with
**503 "Private upload storage is not ready"**.

Files uploaded before the move were in that bucket. We accept they are gone:
old attachments show "File not found".

## Decision (2026-12-11)

We run [Garage](https://garagehq.deuxfleurs.fr), a small S3-compatible object
store, on the Hostinger VPS. Upload volume is low, so disk is not a concern yet.
When disk space becomes a limit, we move to Cloudflare R2. That needs only
new env values, no code change.

## How it works

Nothing changes for the browser. The web app asks the API for a presigned
URL, uploads the file straight to storage, then asks the API to confirm it.
The only difference is that the URL now points at `https://files.gembapms.tech`
instead of AWS.

```
browser ──PUT (presigned)──▶ nginx files.gembapms.tech ──▶ Garage 127.0.0.1:3900
   │                                                          ▲
   └──/api (Vercel)──▶ api.gembapms.tech ──▶ gemba-api ───────┘ (HeadObject/GetObject)
```

The API talks to Garage through the same public address. A presigned
signature covers the hostname, so the API has to sign for the address the
browser will use.

### Code changes (branch `fix/garage-uploads`)

- `apps/api/src/uploads/storage-config.ts` reads the new settings below.
  With no `S3_ENDPOINT`, behaviour is the same as before (AWS).
- `uploads.service.ts`:
  - The readiness check is now provider-neutral when an endpoint is set.
    Our keys must reach the bucket (`HeadBucket`), and an anonymous listing
    request must be refused (401/403). The AWS public-access-block APIs it
    used before do not exist on Garage or R2.
  - The `If-None-Match: *` upload header can be switched off with
    `S3_CONDITIONAL_PUT=false`.

### Verified against Garage v2.6.0 (2026-12-11)

A test that runs the API's exact presigned-upload sequence against
`gemba-uploads-staging` found:

- Presigned PUT works, and the CORS headers come back to a tenant origin.
- The signature binds size and type: a different-size body on the same URL
  gets 403.
- HeadObject returns the declared size and type, so `complete()` works.
- An anonymous GET of the bucket or of an object gets 403.
- **Garage accepts `If-None-Match: *` but ignores it.** A second PUT to the same
  key returns 200 and overwrites. Uploads are unaffected, so the header stays
  on (it is harmless, and it protects us again on AWS or R2). The gap is small:
  only the uploader, within the URL's 60 seconds, could swap in a file of the
  same size and type. Keys are random, and the uploader could upload any file
  anyway.

### API env settings

| Variable | Prod | Staging |
|---|---|---|
| `S3_ENDPOINT` | `https://files.gembapms.tech` | same |
| `S3_REGION` | `garage` | `garage` |
| `S3_BUCKET` | `gemba-uploads-prod` | `gemba-uploads-staging` |
| `S3_ACCESS_KEY_ID` | prod key ID | staging key ID |
| `S3_SECRET_ACCESS_KEY` | prod secret | staging secret |

Each environment gets its own bucket and key, so staging cannot read prod
files. The old `AWS_*` bucket variables can stay; `S3_BUCKET` takes
precedence over them.

## Local development

`docker-compose.yml` runs its own Garage, so uploads work locally without
touching the VPS. Two services do it:

- `garage` runs Garage v2.6.0 in single-node mode with `infra/garage/garage.dev.toml`.
  On first start it creates the `gemba-uploads-dev` bucket and a fixed dev key.
  It listens on `127.0.0.1:3900`, and inside Docker it is also reachable as
  `garage.localhost`.
- `garage-cors` runs once, sets the CORS rule from `infra/garage/cors.json` on
  the bucket, then exits.

The dev key, secret and `rpc_secret` are public on purpose. They only work
against this local container, which is bound to `127.0.0.1`. Never use them
anywhere else.

### Setup for each developer

1. Pull the branch that includes this setup (staging or later).
2. Check `apps/api/.env`, if you have one. It overrides `.env.example`, so:
   - copy the five `S3_*` lines from `apps/api/.env.example` into it, or
   - remove the old `AWS_*` bucket and key lines from it.

   The `S3_*` values take precedence over `AWS_*`, so copying them is enough.
3. Start things:
   - **Everything in Docker:** `docker compose up`. Garage starts with the API.
   - **API on your machine, outside Docker:** `docker compose up -d garage garage-cors`,
     then run the API as usual.
4. Upload a logo or document in the web app. `docker compose logs garage-cors`
   should end with `CORS set on gemba-uploads-dev`.

### Why `garage.localhost`

The browser uploads straight to Garage with a presigned URL, and the signature
covers the hostname. The API and the browser must therefore use the same
hostname. Browsers send `*.localhost` to your own machine, and the compose
network alias sends it to the Garage container. One URL,
`http://garage.localhost:3900`, works from both.

### Troubleshooting

- **Upload fails with a network error, API outside Docker:** your system may not
  resolve `garage.localhost` (seen on some macOS setups). Test with
  `curl -I http://garage.localhost:3900`. If the name does not resolve, add
  `127.0.0.1 garage.localhost` to `/etc/hosts`.
- **403 `SignatureDoesNotMatch`:** the API and the browser are using different
  hostnames. Keep `S3_ENDPOINT=http://garage.localhost:3900`. Do not use
  `localhost` or `garage`.
- **Upload stuck, then a CORS error in the browser console:** `garage-cors` did
  not finish. Run `docker compose up garage-cors` and read its output.
- **Still going to AWS:** `S3_ENDPOINT` is empty in your `apps/api/.env`. See step 2.
- **Wipe local files:** `docker compose rm -sf garage && docker volume rm <project>_garage_data`,
  or `docker compose down -v`. That also deletes the database.

## Setup steps

Run these yourself. The **[VPS]** steps need SSH, so use mobile data, not
the home Wi-Fi. Steps 1 and 6 can be done from any network.

### 1. DNS (hPanel)

Add an `A` record `files.gembapms.tech` → `91.108.122.59`.

### 2. [VPS] Check disk space

```bash
df -h /
```

Choose a capacity for step 4 that leaves room for Postgres and Docker images.
`20G` is plenty for now.

### 3. [VPS] Config and container

```bash
sudo mkdir -p /etc/garage /var/lib/garage/meta /var/lib/garage/data
sudo tee /etc/garage/garage.toml >/dev/null <<EOF
metadata_dir = "/var/lib/garage/meta"
data_dir = "/var/lib/garage/data"
db_engine = "lmdb"
metadata_auto_snapshot_interval = "6h"
replication_factor = 1

rpc_bind_addr = "[::]:3901"
rpc_public_addr = "127.0.0.1:3901"
rpc_secret = "$(openssl rand -hex 32)"

[s3_api]
s3_region = "garage"
api_bind_addr = "[::]:3900"
root_domain = ".s3.files.gembapms.tech"

[admin]
api_bind_addr = "[::]:3903"
admin_token = "$(openssl rand -base64 32)"
metrics_token = "$(openssl rand -base64 32)"
EOF
sudo chmod 600 /etc/garage/garage.toml

docker run -d --name gemba-garage --restart unless-stopped \
  --network gemba \
  -p 127.0.0.1:3900:3900 \
  -v /etc/garage/garage.toml:/etc/garage.toml:ro \
  -v /var/lib/garage/meta:/var/lib/garage/meta \
  -v /var/lib/garage/data:/var/lib/garage/data \
  --log-driver json-file --log-opt max-size=10m --log-opt max-file=3 \
  dxflrs/garage:v2.6.0
```

Only the S3 port (3900) is published, and only on localhost. The RPC and admin
ports stay inside the container.

### 4. [VPS] Layout, buckets and keys

The image has no shell, so run the CLI like this:

```bash
alias garage="docker exec gemba-garage /garage"
garage status                       # copy the node ID (the first few characters are enough)
garage layout assign -z dc1 -c 20G <node_id>
garage layout apply --version 1

garage bucket create gemba-uploads-prod
garage bucket create gemba-uploads-staging
garage key create gemba-api-prod      # note the Key ID and Secret key it prints
garage key create gemba-api-staging
garage bucket allow --read --write --owner gemba-uploads-prod    --key gemba-api-prod
garage bucket allow --read --write --owner gemba-uploads-staging --key gemba-api-staging
```

`--owner` lets the key set CORS on its bucket in step 6.

### 5. [VPS] nginx and certificate

`/etc/nginx/sites-available/files.gembapms.tech`:

```nginx
server {
    listen 80;
    server_name files.gembapms.tech;

    client_max_body_size 25m;        # API allows uploads up to 20 MB
    proxy_request_buffering off;

    location / {
        proxy_pass http://127.0.0.1:3900;
        proxy_set_header Host $host; # the signature covers the Host header
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/files.gembapms.tech /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d files.gembapms.tech
```

### 6. CORS (from the laptop, no SSH needed)

Browsers upload from tenant subdomains (`<slug>.bees.gembapms.com`,
`<slug>.staging.gembapms.com`), so CORS allows any origin. That is safe here:
CORS is not the security control. Each upload needs a presigned URL that the
API signs for a single key, expires after 60 seconds, and is bound to the
file's type and size.

`cors.json`:

```json
{
  "CORSRules": [{
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }]
}
```

Run this once per bucket, using that bucket's own key:

```bash
AWS_ACCESS_KEY_ID=<key id> AWS_SECRET_ACCESS_KEY=<secret> AWS_DEFAULT_REGION=garage \
  aws s3api put-bucket-cors --endpoint-url https://files.gembapms.tech \
  --bucket gemba-uploads-staging --cors-configuration file://cors.json
```

Then confirm that anonymous access is refused. This is what the readiness
check tests, and it should print `403`:

```bash
curl -s -o /dev/null -w '%{http_code}\n' 'https://files.gembapms.tech/gemba-uploads-staging?list-type=2'
```

### 7. [VPS] API env and rollout (staging first)

1. Add the staging values from the table to `/home/deploy/.env.staging`.
2. Merge the `fix/garage-uploads` PR into `staging`. CI deploys the new image,
   and recreating the container picks up the new env file.
   (`docker restart` does **not** reload `--env-file`. If you change env
   without a deploy, recreate the container.)
3. Smoke test on staging: upload an image (for example an employee photo),
   confirm it displays, then upload a PDF and download it.
   - Garage v2.6.0 accepts the `If-None-Match` header (see above). If a
     future version starts rejecting it with **501**, add
     `S3_CONDITIONAL_PUT=false` and recreate the container.
4. Repeat steps 1–3 for prod (`/home/deploy/.env`) once staging works.

## Follow-ups

- **Offsite backup of `/var/lib/garage`.** The files now live on the same
  machine as the database. A nightly `rclone`/`restic` copy to another
  provider is the next step.
- Monitor disk usage. When uploads approach the layout capacity, either raise
  it (`garage layout assign … -c <bigger>` + `layout apply --version N+1`) or
  move to R2.
