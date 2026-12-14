# TypeType server copies

An optional companion service for [TypeType](https://github.com/TypeType-Video/TypeType), like the recommender:
keep a playlist and its videos are downloaded once to your own server, then played from there.

- Users press **Keep on server** on a playlist; new videos in it are picked up automatically: within about
  10 minutes while the user is using TypeType, otherwise the next time they play a video or open Server Copies
  (playlists are private, so they are read with the user's own sign-in, which lasts an hour).
- The player uses the server copy when there is one and falls back to normal playback when there isn't.
- Admins choose who may keep playlists, each user's space and top quality, and see the download queue.
- One file per video, shared by everyone who keeps it.

It uses TypeType's own sign-in, playlists and Downloader, and needs nothing new in TypeType's server. TypeType's
web app does need a small patch so the player and playlist page know about it: see [step 1](#install-with-docker-compose).

| Your copies                                                                                               | Admin: settings                                                                                                          | Admin: storage and downloads                                                                                      |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| [![Your kept playlists and their videos](docs/screenshots/my-copies.png)](docs/screenshots/my-copies.png) | [![Who can keep playlists, space and quality](docs/screenshots/admin-settings.png)](docs/screenshots/admin-settings.png) | [![Files on disk and the download queue](docs/screenshots/admin-storage.png)](docs/screenshots/admin-storage.png) |

<sub>Shown with Blender Studio's open movies (CC BY).</sub>

## Install with docker compose

1. Build TypeType's web app with the Server Copies patch
   ([one commit](https://github.com/claygorman/TypeType-Frontend/compare/dev...feat/server-copies) on top of
   upstream; without the service it behaves exactly like upstream) and point `.env` at it:

   ```sh
   docker build -t typetype-web:server-copies \
     https://github.com/claygorman/TypeType-Frontend.git#feat/server-copies
   ```

   ```sh
   TYPETYPE_WEB_IMAGE=typetype-web:server-copies
   ```

2. Copy [`docker-compose.server-copies.yml`](docker-compose.server-copies.yml) next to TypeType's
   `docker-compose.yml`.
3. In TypeType, create a normal user for downloads (for example `server-copies`), and add its password to `.env`:

   ```sh
   SERVER_COPIES_TYPETYPE_PASSWORD=the-password
   ```

4. Start TypeType with the file added:

   ```sh
   docker compose -f docker-compose.yml -f docker-compose.go.yml -f docker-compose.server-copies.yml up -d
   ```

5. Sign in to TypeType as an admin, open `/server-copies/admin` and turn it on.

The copies go in the `server_copies` volume. To use a folder on a bigger disk, change the volume line in the file,
for example `- /mnt/videos/typetype:/copies`; the folder must be writable by user id 1000.

## Behind a reverse proxy

Nothing extra to set up. The service is reached through TypeType's web container under `/server-copies/`, on the same
domain as the app, so the Caddy, nginx and Traefik setups in TypeType's
[reverse proxy guide](https://typetype-video.github.io/Docs-TypeType/self-hosting/reverse-proxy) cover it unchanged:
no second hostname, no extra route, no `ALLOWED_ORIGINS` change. Don't publish its port.

Playback links are relative and signed for one user, so they work on any domain and over HTTPS. Seeking uses
ordinary range requests, which those proxies pass through (checked with the guide's Caddy and nginx examples).

## Settings

Only connection details are set in the environment. Everything else is on the admin page.

| Variable                                    | Default   |                                                                                                                               |
| ------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `SERVER_COPIES_DATABASE_URL`                | —         | Postgres URL; the database is created if the user may create databases                                                        |
| `TYPETYPE_SERVER_URL`                       | —         | TypeType's server, e.g. `http://typetype-server:8080`                                                                         |
| `DOWNLOADER_SERVICE_URL`                    | —         | TypeType-Downloader, e.g. `http://typetype-downloader:18093`                                                                  |
| `SERVER_COPIES_TYPETYPE_USER` / `_PASSWORD` | —         | The TypeType user that downloads run as                                                                                       |
| `SERVER_COPIES_DIR`                         | `/copies` | Folder for the copies                                                                                                         |
| `SERVER_COPIES_MEDIA_SECRET`                | generated | Key for playback links; made and stored on first start if unset                                                               |
| `PORT`                                      | `8095`    |                                                                                                                               |
| `DOWNLOADER_DATA_DIR`                       | —         | Optional: the Downloader's storage, mounted read-only, to show its free space ([below](#optional-watch-the-downloaders-disk)) |
| `DOWNLOADER_MIN_FREE_PERCENT` / `_BYTES`    | —         | Optional: copy of the Downloader's `STORAGE_MIN_FREE_PERCENT` / `_BYTES`, to mark where it stops on that bar                  |

Secrets can also be given as files with a `_FILE` suffix.

### Optional: watch the Downloader's disk

Every video passes through TypeType's Downloader first. When the disk it stores files on runs low, it refuses new
downloads (HTTP 507), and Server Copies pauses its queue and says so on the admin page. To also see that disk's free
space on **Admin → Storage & downloads**, mount it into this service **read-only** and point `DOWNLOADER_DATA_DIR` at
it. The service only reads the free space; it never touches the files.

With TypeType's default setup the Downloader stores files in Garage, so mount Garage's data volume:

```yaml
services:
  typetype-server-copies:
    volumes:
      - garage_data:/downloader-data:ro
    environment:
      DOWNLOADER_DATA_DIR: /downloader-data
      # Optional: the same values as the Downloader's STORAGE_MIN_FREE_*, to draw its limit on the bar.
      DOWNLOADER_MIN_FREE_PERCENT: "10"
      DOWNLOADER_MIN_FREE_BYTES: "20000000000"
```

With `STORAGE_BACKEND=local`, mount the Downloader's `DATA_DIR` volume the same way. On Kubernetes, put that
folder on a volume both pods can mount (on one node, a `local-path` claim works), read-write in the Downloader and
read-only here.

## Development

```sh
pnpm install
pnpm dev        # server on :8095
pnpm dev:web    # pages with hot reload
pnpm check && pnpm test
```

## License

AGPL-3.0, like TypeType's server.
