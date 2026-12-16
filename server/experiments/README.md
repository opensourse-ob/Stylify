# Private template avatar review

This local experiment is separate from onboarding generation. It creates a raw donor for review and has no activation action. Use only approved templates and photos. Keep inputs and the registry outside the repository.

Set `STYLIFY_ENABLE_TEMPLATE_AVATAR_EXPERIMENT=true` and point `STYLIFY_TEMPLATE_AVATAR_REGISTRY` to a private JSON file. Register each approved preset separately, with its own native-size head and upper-neck mask. The editable mask area is transparent. Record checksums from the exact approved files.

```json
{
  "rectangle": {
    "template": { "path": "/private/location/template.png", "sha256": "<sha256>" },
    "mask": { "path": "/private/location/head-mask.png", "sha256": "<sha256>" }
  }
}
```

From the repository root, run the local preflight with no credentials or API calls.

```sh
node server/experiments/templateAvatarReview.mjs --check rectangle /private/location/photo.jpg
```

Use `--request` instead of `--check` only when explicitly running a paid experiment. Supply `OPENAI_API_KEY` through your local shell. One masked edit is requested with SDK retries disabled. A successful raw candidate is written to a new private temporary directory for manual review. Never treat it as pixel-identical to the template.

A registry entry confirms the selected input bytes. A human still needs to approve the mask boundary for each template. Automatic head attachment, exposed-skin occlusion, and candidate activation are disabled.

## Rectangle composite in the existing generation flow

The server can opt in with `STYLIFY_ENABLE_RECTANGLE_HEAD_COMPOSITE=true`. Register the approved `avatar-34-2-headless-clean.png` and an approved head/hair/upper-neck request mask under `rectangle` in the same private registry. The server pins the template to the exact copy approved for the private comparison. Missing or mismatched inputs fail before an API request. Leave the flag off to use the existing generation path. The separate review command remains available.

The in-app branch reuses the existing reference-photo normalization and makes one image edit without SDK retries. It expands the registered mask over the upper backdrop for crown clearance and narrows it near the neck to protect the shoulders. The server saves the returned PNG as `raw.png` in a new private `stylify-rectangle-raw-*` directory under its system temp directory before compositing and normal activation. The raw image is outside the public static directory and repository. Delete these private diagnostic copies when they are no longer needed.

The request uses the configured server image model (default `gpt-image-2`). Rectangle keeps its own crown and hair extraction geometry and aligns the detected donor chin to its template neck at native scale. The sweater occlusion remains private.

## Apple composite

Enable Apple separately with `STYLIFY_ENABLE_APPLE_HEAD_COMPOSITE=true`. The Apple registry entry uses the exact approved Photopea copy of canonical avatar-36 and its own request mask. The detected donor chin is aligned to avatar-36’s neck while retaining the Apple-specific extraction and hair boundaries. The retained opaque template pixels were verified against avatar-36. The request framing and fixed mask can still clip hair or leave a jaw seam on new donors. Apple raw responses use a private `stylify-apple-raw-*` directory.

## Pear composite

Enable Pear separately with `STYLIFY_ENABLE_PEAR_HEAD_COMPOSITE=true`. The Pear registry entry uses the approved `avatar-40(1).png` from canonical avatar-40 and a dedicated request mask. Pear aligns the detected donor chin to the retained template neck. A short contour-based feather retains the jaw, with a dark-strand allowance below it for hair tips. This is a local experiment and requires a usable single-face contour. The shoulders, tank neckline, and body stay outside the blend. Fine or light strands can still clip, and different donors may leave a visible seam. Pear raw responses use a private `stylify-pear-raw-*` directory.

All three presets use local macOS Vision through Swift and require one detectable face within the supported framing. Alignment is translation only. Each preset’s extraction geometry still limits hair coverage, and the dark-strand allowance can miss fine or light strands. Tone changes or a slight join may remain.

The in-app composite flags are ignored in production mode. A local quota override requires development mode, an explicit loopback host of `127.0.0.1`, and a matching authenticated account. Keep the flags, registry path, and bypass account identifier in local runtime configuration.

## Optional canonical body skin matching

In the in-app composite registry, add a `skinMask` object next to `template` and `mask` for each reviewed template. Use the same private `path` and `sha256` fields. The skin mask is a native-size grayscale PNG. White selects body skin, black protects everything else, and intermediate values feather the correction. Review the mask on the exact checksum-pinned body before enabling it. Apple and Pear have been replayed locally. Rectangle still needs its approved body and a reviewed skin mask.

The compositor samples both cheeks on the raw donor and protected skin on the canonical neck. It applies a bounded Lab offset to the masked body before blending the head. The original composite path is used when the skin mask is absent, invalid, or sampling is unreliable. The server logs only a preset and status for this step. The mask does not affect the OpenAI request. Keep all registry files and images outside the repository. This path still requires macOS Vision and is disabled in production.
