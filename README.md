# Stylify

Stylify is a portfolio MVP for previewing outfits on an avatar. It combines photo-based avatar generation with calibrated 2D clothing overlays. The fitting room lets users mix tops, outerwear, bottoms, and shoes, then save and reopen outfits.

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

Catalog images are product thumbnails. Wear assets are separately authored, usually transparent overlays that fit the avatar canvas. The client manifest maps recognized catalog items to their Wear assets and source placements. Canonical body landmarks drive category-specific alignment, and local garment masks adjust details such as cuffs or hems. The main fitting room and Saved Looks share the preview renderer.

## Avatar generation

After sign-in, the user uploads a reference photo and selects a body preset. The authenticated Express API handles the photo and calls the image-generation provider from the server. Generation status is stored in PostgreSQL, and the client retrieves the finished image through an authenticated route. Clothing fitting runs in the client using the selected preset and calibrated geometry.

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

## Demo

Deployment URL pending. A portfolio walkthrough can show sign-in, a prepared avatar, top and bottom changes, shoes, and saving and reopening a look. Use only consented or synthetic demo imagery.

