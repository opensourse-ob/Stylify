# Stylify — Avatar Outfit Preview

A portfolio project for previewing outfits on a personalized avatar. Stylify combines photo-based avatar generation with calibrated 2D clothing overlays. The fitting room lets users mix tops, outerwear, bottoms, and shoes, then save and reopen outfits.

## MVP features

- Sign up, sign in, recover an account, and create an avatar from a reference photo.
- Browse a curated catalog and try on compatible garments.
- Preview and save outfits with consistent catalog fit intent.
- Keep the current Pear outfit visible while the next outfit loads.

## Body presets and fitting

- **Rectangle** uses calibrated Wear overlays as the source placements.
- **Apple** adapts Rectangle clothing with a shared affine transform and selected item-specific warps. Its supported shoes use dedicated Wear overlays and conditional foot occlusion.
- **Pear** uses the shared affine transform, canonical Pear landmarks, and local corrections for selected garments. Shoes share a Pear rendering path.
- **Hourglass** has a basic layout fallback only. **Triangle** is unsupported.

## Architecture

- **Avatar generation:** After sign-in, users upload a reference photo and choose a body preset. The Express API requests the avatar from the image provider, stores generation status in PostgreSQL, and serves the finished image through an authenticated route.
- **Catalog and Wear assets:** Product thumbnails represent items in the catalog. The client manifest maps supported items to transparent Wear overlays and calibrated source placements.
- **Body-type fitting:** Rectangle provides source placements. Apple and Pear share an affine fit based on canonical landmarks, with local corrections for selected garments.
- **Client-side rendering:** React layers images and canvas-rendered garment corrections over the avatar. Pear keeps the previous outfit visible while the next one loads.
- **Saved Looks:** Saved outfits reference catalog items, preserve their catalog fit intent, and use the same preview renderer as the fitting room.

## Local setup

Prerequisites: Node.js and npm, a Supabase project for Auth, and a PostgreSQL database with the Stylify base schema and catalog data. Apply the migrations required by the release to that base schema before running the app. The checked-in migrations are incremental and do not replace a base-schema or catalog bootstrap.

Use the repository `.env.example` for the server settings and `client/.env.example` for the Vite client settings. Replace the placeholders locally.

### Server environment

```dotenv
DATABASE_URL=<postgres-connection-string>
SUPABASE_URL=<supabase-project-url>
SUPABASE_ANON_KEY=<supabase-anon-key>
OPENAI_API_KEY=<server-only-api-key>
OPENAI_IMAGE_MODEL=<optional-supported-image-model>
PORT=3000
```

### Client environment

```dotenv
VITE_SUPABASE_URL=<supabase-project-url>
VITE_SUPABASE_ANON_KEY=<supabase-anon-key>
VITE_API_URL=http://localhost:3000
```

Keep database credentials and provider API keys on the server. Vite variables are included in the browser build.

Run the two services in separate terminals from the repository root:

```sh
cd server
npm ci
npm run dev
```

```sh
cd client
npm ci
npm run dev
```

The API defaults to `http://localhost:3000` and exposes `/health`. Vite normally opens at `http://localhost:5173`. Configure Supabase Auth redirect URLs for your local client origin if email confirmation or password recovery is enabled.

## Limitations

- The wardrobe is curated. Adding a garment requires a compatible Wear asset and calibrated source placement.
- Fit depends on how closely the generated avatar matches the canonical pose, crop, and body proportions.
- This is 2D visualization. It does not predict clothing size, fabric drape, or physical fit.
- Reference photos and generated avatar images are stored on the server filesystem. A hosted demo needs persistent storage and must keep those images behind authenticated routes.

## Screenshots / Demo walkthrough

Deployment URL pending.

The first public walkthrough should use an approved synthetic sample avatar and the existing catalog and outfit renderer. Keep photo uploads and paid generation out of the public walkthrough. Show Saved Looks through a local capture until an interactive demo can keep those records isolated.

For an authenticated deployment, run the API from `server/` with persistent private image storage and an initialized PostgreSQL database. Configure the frontend’s `VITE_API_URL`, Supabase redirect URLs, and `CORS_ALLOWED_ORIGINS` on the API when the client uses a different origin. The experimental compositor requires macOS Vision and private registry assets and is disabled in production. The standard image generation path is a separate paid integration.

Real application captures pending. See the [screenshot checklist](docs/images/README.md) for capture filenames and privacy guidance.

1. **Main outfit preview** — A full outfit on the avatar, showing how garment layers compose.
2. **Catalog and avatar** — Product thumbnails beside the avatar, with a garment shown in Wear preview.
3. **Pear outfit fitting** — A complete Pear look showing where the top and bottoms sit on the avatar.
4. **Shoes** — A close-up of a supported pair positioned on the avatar.
5. **Saved Looks** — A saved outfit in the library, ready to reopen in the fitting room.
6. **Authentication and avatar generation** — The sign-in and avatar setup flow using demo-safe imagery.

