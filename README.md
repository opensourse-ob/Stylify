# Stylify — Avatar Outfit Preview

Stylify is a virtual fitting room for building outfits on a personalized avatar. Choose a body preset, create an avatar from a reference photo, and try on tops, outerwear, bottoms, and shoes from a curated catalog. Saved Looks lets you revisit an outfit later.

**Portfolio status.** The source is available on GitHub. The signed-in application runs locally. This repository has no public app deployment.

## Interface walkthrough

[![Stylify fitting room with a striped sweater, jeans, and sneakers](docs/images/04-demo-poster.jpg)](https://raw.githubusercontent.com/opensourse-ob/Stylify/main/docs/media/stylify-demo.mp4)

[Watch the local application demo](https://raw.githubusercontent.com/opensourse-ob/Stylify/main/docs/media/stylify-demo.mp4) · MP4, 41 seconds

The recording shows profile setup, reference-photo upload, avatar generation, clothing try-on, and saving and reopening a look. The generation wait is shortened and labeled in the video.

| Sign in | Set up a style profile | Open the fitting room |
| --- | --- | --- |
| ![Stylify sign-in screen with empty fields](docs/images/02-sign-in.jpg) | ![Onboarding questionnaire with body preset choices](docs/images/01-onboarding.jpg) | ![Catalog and outfit controls beside the generated avatar](docs/images/03-fitting-room.jpg) |

## Technology stack

- **Frontend:** React, TypeScript, Vite, and React Router. Garments render as layered images and canvas effects.
- **Backend:** Node.js, Express, PostgreSQL, and Supabase Auth. Sharp preprocesses photos and decodes image output.
- **Avatar generation:** The server calls the OpenAI Images API. A generation record tracks the attempt, and the finished avatar is served through an authenticated route.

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

## Verify locally

From `server/`, run `npm test` for the server suite and shared fitting, catalog, and Saved Looks fixtures. Run `npm run typecheck` for the server TypeScript check. From `client/`, run `npm run build` for the client type check and production bundle.

## Limitations and experimental work

- The wardrobe is curated. Each supported item needs a compatible Wear asset and calibrated placement.
- Fit depends on how closely the avatar matches the canonical pose, crop, and proportions. The preview is a 2D styling tool and does not predict garment size or physical fit.
- Avatar generation requires a configured image provider, uses a monthly quota, and can incur API charges. Uploaded photos and finished avatars are stored on the local server and accessed through authenticated routes.
- The canonical-body head compositor and automatic skin matching are tracked in [draft PR #19](https://github.com/opensourse-ob/Stylify/pull/19). The experiment requires macOS Vision and checksum-verified private assets. Pear and Apple have local replay evidence. Rectangle needs its approved template and skin mask. That experimental path is separate from this release.
