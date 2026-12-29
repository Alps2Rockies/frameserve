# Frame-Serve 📸

**A digital photo frame served over the web.**

Frame-Serve turns a folder of photos into a full-screen slideshow you can open in any browser: TVs, tablets, old laptops, wall displays and kiosks. There are no galleries, uploads or databases. The photos folder is the source of truth.

This is a fork of [davidhfrankelcodes/frameserve](https://github.com/davidhfrankelcodes/frameserve).

## What's changed in this fork

- **Photo grids:** up to 20 × 10 or 10 × 20.
- **Simple timing:** choose how long each photo stays, from 1 to 60 seconds.
- **One-at-a-time changes:** one vertical photo is replaced while the others stay, in a random position.
- **Subfolders:** photos in all subfolders are included.
- **Better shuffle:** photos already shown are remembered in the browser, even across reloads, to cut down on repeats.
- **Transitions:** choose a group on the settings page. **Random All** uses all 33 effects, **Random Standard** the original 23, and there are **Fade & Zoom**, **Zoom**, **Slide**, **Wipe**, **Fade**, **Color reveal** and **None**. When several photos change together, each gets a different effect if the group has enough.
- **Blurred background:** optional, instead of black.
- **Ken Burns effect:** a slow zoom and pan on each photo.
- **Click or tap to navigate:** right half for forward, left half for back.
- **Settings page:** change everything at `/admin`, plus an on-screen menu.
- **Bug fix:** `order=name_asc` now sorts correctly.

## Docker image

```
ghcr.io/alps2rockies/frame-serve:latest
```

This fork is published to GitHub Container Registry for 64-bit Intel/AMD (`linux/amd64`). It is rebuilt each time `main` changes, and each build is also tagged `sha-<full commit id>` so you can go back to an earlier one. The `davidhfrankelcodes/frame-serve` image does **not** include the changes above.

**Coming from the old name, `frameserve`?** The old image address still gets every update, so nothing breaks if you leave it. To switch, change only the image address to `ghcr.io/alps2rockies/frame-serve` with the same tag. Keep your existing `/config` folder or volume and your settings stay.

To try changes before they become `latest`, push them to the `beta` branch and use `ghcr.io/alps2rockies/frame-serve:beta`. Switch the tag back to `latest` at any time.

## Quick start

```bash
docker run -d --name frame-serve --restart unless-stopped \
  -p 8080:80 \
  -v /path/to/photos:/photos:ro \
  -v frameserve-config:/config \
  -e AUTH_TOKEN=some-long-random-string \
  ghcr.io/alps2rockies/frame-serve:latest
```

Open `http://<your-server>:8080/?token=YOURTOKEN` once on each device.

To update:

```bash
docker pull ghcr.io/alps2rockies/frame-serve:latest
docker rm -f frame-serve
```

Then run the `docker run` command again. Saved settings stay in the `frameserve-config` volume.

## Docker Compose (build from source)

The included compose file builds the image on your own machine. Use this to change the code, or on hardware other than Intel/AMD.

```bash
git clone https://github.com/alps2rockies/frame-serve.git
cd frame-serve
mkdir -p photos          # add your pictures here; subfolders are fine
docker compose up -d --build
```

**Set your own token.** The compose file's default is `change-me-to-your-password`. Put your own in a `.env` file next to `docker-compose.yaml`:

```
AUTH_TOKEN=some-long-random-string
HOST_PORT=8080
```

## Unraid

1. Create the settings folder in the Unraid terminal:
   ```bash
   mkdir -p /mnt/user/appdata/frame-serve && chown 65532:65532 /mnt/user/appdata/frame-serve
   ```
2. On the **Docker** tab, add or edit the container:
   - **Repository:** `ghcr.io/alps2rockies/frame-serve:latest`
   - **Port:** container `80` to host `8080`
   - **Path:** container `/photos` to your picture share, read-only
   - **Path:** container `/config` to `/mnt/user/appdata/frame-serve`, read/write
   - **Variables:** `AUTH_TOKEN`
3. Click **Apply**.

To update, wait for the build to finish (see the **Actions** tab on GitHub), then on the **Docker** tab click **Check for Updates** and **apply update**.

## Settings

Each device that opens the slideshow gets its own settings, saved on the server. Open `/admin`, or tap or move the mouse to show the **☰** button and choose **All settings**. Pick any device there to change it, from that device or another one; the change arrives within a few seconds.

- **Names:** a new device is called something like `Screen 4F2A`. Rename it on the settings page. Opening `/?device=Kitchen` makes a browser the device named Kitchen, so a bookmark keeps working after browser data is cleared.
- **Use on this screen:** makes the current browser the chosen device.
- **Delete device:** removes it and its settings. If it is still open it carries on with the defaults, and it is added again when reloaded.

The **☰** menu (or the **M** key) has sliders for grid size, frame shape, time each photo stays, photos changed at once and animation length, plus Ken Burns, background, photo fit and image size. Ken Burns turns off when more than 20 photos are on screen (across × down). It also has a full screen button (not available on iPhone). **Use default** clears this device's choices. URL options override them.

Device settings are saved in `/config/devices.json` and the cache size in `/config/settings.json`, so keep `/config` on a volume and writable.

| Container variable | What it does |
|---|---|
| `AUTH_TOKEN` | Password for the whole app |

Older variables such as `IMAGES_PER_SLIDE` still set the starting values until you first save.

**Grid size** sets how many photos are on screen, and shows how many. It says "up to" when some photos may take two frames. **Frame shape** runs from tall through square to wide. The grid is worked out from both and the shape of the screen, and adjusts by itself when a device is turned or its window is resized. The largest grid is 20 × 10 or 10 × 20, so some shapes stop sooner. The frame shape does not affect which photos are shown, and does nothing with a single image.

**Let photos take two frames** is on to start with. With tall frames, a wide photo takes two side by side. With wide frames, a tall photo takes two, one above the other. With square frames, or when this is off, every photo takes one.

**Time each photo stays** runs from 1 to 60 seconds. How often photos change is worked out from it: with 20 photos on screen, 2 changed at once and 30 seconds each, 2 photos change every 3 seconds. The shortest time between changes is 0.2 seconds, so a large grid may say "at least". Raise **Photos changed at once** to go faster.

**Animation length** is how long a change takes, 0 to 5 seconds, and at most 90% of the time between changes.

**Photos changed at once** is a slider from **All** to 30. It pulls back to the number of frames on screen (across × down) if set higher. **All** changes the whole screen. Photos that change together start at slightly different, random moments.

**Border between photos** applies in both photo fit modes, takes the background color (black with Blur), and never goes around the outside. Set the width to 0 for none.

**Outside border** is a separate, optional frame around the screen, with its own width from 0 (off) to 20 pixels. It also takes the background color (black with Blur).

If pictures are held up while resized copies are being made, a **Creating image cache - performance may be affected.** message flashes at the top of the screen.

**Image size** is **Original**, **Compressed** (the default, longest side 800 pixels) or **Ultra compressed** (400 pixels). Smaller copies are JPEGs, made when first needed and kept in `/config/cache`. **Max cache size** limits that folder (default 4096 MB, or 4 GB); the oldest copies are removed first. **Clear cache** on the settings page empties it. Your originals are never changed. GIFs, WebP files, transparent images and photos already small enough are used as they are.

**Background** can be blur, black, off black, dark grey, grey, light grey or white.

The **Day / Night** icon, at the bottom of the menu and the top of the settings page, switches between Auto, Day and Night each time you tap it. It sets a light or dark look for the menu and settings pages and applies at once. **Auto** follows the device's own setting. The photos and background colour are not affected.

## Per-screen URL options

These override a device's settings, for example `/?count=3&seconds=4&bg=blur`.

| Option | Values |
|---|---|
| `grid` (grid size) | `1` to `20`, photos along the longer side of the grid |
| `shape` (frame shape) | `1:2`, `9:16`, `2:3`, `3:4`, `4:5`, `1:1`, `5:4`, `4:3`, `3:2`, `16:9` or `2:1` (width:height) |
| `count` (across) | `1` to `20`; `count` and `rows` set an exact grid that does not adjust to the screen, and one left out is 1 |
| `rows` (down) | `1` to `20`; only one of `count` and `rows` may exceed 10 |
| `stay` | seconds each photo stays, `1` to `60` |
| `duration` | animation length in seconds, `0` to `5` |
| `seconds` | an exact time between changes, `0.1` to `300`, used instead of `stay` |
| `shuffle` | `1` or `0` |
| `kenburns` | same values as `KEN_BURNS` |
| `transition` | `random` (all), `standard`, `fade-zoom`, `zoom`, `slide`, `wipe`, `fade`, `color-reveal`, `none`, or one effect such as `spin` |
| `bg` | `blur`, `black`, `offblack`, `darkgrey`, `grey`, `lightgrey`, `white` |
| `theme` | `auto`, `day`, `night` |
| `twoframes` | `1` or `0` |
| `changes` | `all`, or `1` to `30` |
| `outerwidth` | outside border, `0` (off) to `20` pixels |
| `border` | `0` to `20` pixels between photos |
| `fit` | `contain` (default), `cover` |
| `order` | `mtime_desc` (default), `mtime_asc`, `name_asc`, `name_desc` |
| `refresh` | seconds between folder re-scans (default `60`) |
| `hud` | `1` shows the status overlay |
| `resize` | `off`, `compressed`, `ultra` |
| `awake` | `0` stops requesting that the screen stay on |

## Controls

| Input | Action |
|---|---|
| Click or tap right half, or **→** | Forward |
| Click or tap left half, or **←** | Back |
| **Space** | Pause or resume |
| **F** | Fullscreen |
| **H** | Show or hide the status overlay |

## Phones and tablets

- **Keeping the screen on needs HTTPS.** Browsers only allow the Wake Lock feature over HTTPS (or `localhost`), so put Frame-Serve behind a reverse proxy with a trusted certificate.
- **Tap once** after the page loads to go fullscreen. Later taps move forward or back.
- If you leave fullscreen or reload the page, tap once again.
- On Android, choose **Add to Home screen** in Chrome to open it like an app.
- Battery saver can override keep-awake. Keep a wall-mounted device plugged in.
- `?fullscreen=0` turns off fullscreen and `?awake=0` turns off keep-awake.

### Reverse proxy

Point the proxy at `http://<your-server>:8080` and have it send the `X-Forwarded-Proto` header (most do by default). Serve Frame-Serve at the root of its own hostname, such as `frame.example.com`, not under a subfolder. Set `AUTH_TOKEN`, especially if the address is reachable from the internet.

## Photos

- Formats: JPG, PNG, WebP and GIF. HEIC is not supported.
- Hidden files and folders, and Synology `@eaDir` folders, are skipped.
- Symlinked folders are not followed.
- Set photo fit to **Crop Photo** to remove the gaps around photos.
- A vertical photo may be reused to fill an empty spot.

## Troubleshooting

- **Cache size will not save:** `/config` must be writable by user `65532`.
- **Settings have no effect:** check for URL options on that screen.
- **No pictures:** add `?hud=1` to see the status message, and check the container logs.
- **Choppy animation on older devices:** use a smaller grid, or turn off Ken Burns or blur.

## Endpoints

| Path | Purpose |
|---|---|
| `/` | Slideshow |
| `/info` | Usage help |
| `/api/photos` | List of photos |
| `/admin` | Settings page |
| `/api/cache` | Cache size (GET), clear it (POST) |
| `/api/cache/status` | Number of resized copies being made |
| `/api/devices` | List of devices |
| `/api/device` | Read, change (POST) or delete one device |
| `/api/device/register` | A slideshow announcing itself (POST) |
| `/api/config` | Current settings |
| `/api/settings` | Save settings (POST) |
| `/photos/<path>` | Image files |
| `/thumbs/<path>` | Resized image files |
| `/healthz` | Health check (no password) |
