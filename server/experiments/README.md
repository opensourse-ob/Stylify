# Local canonical avatar composite experiment

Rectangle, Apple and Pear can opt in independently with `STYLIFY_ENABLE_RECTANGLE_HEAD_COMPOSITE`, `STYLIFY_ENABLE_APPLE_HEAD_COMPOSITE` and `STYLIFY_ENABLE_PEAR_HEAD_COMPOSITE`. Set only the desired flags to `true` on a local development server. Production mode ignores them. Use `OPENAI_IMAGE_MODEL=gpt-image-2` to match the local pilot.

Point `STYLIFY_TEMPLATE_AVATAR_REGISTRY` to a private JSON file outside the repository and static directories. For each enabled preset, add an entry keyed by `rectangle`, `apple` or `pear` with `template` and `mask` objects. Both objects have an absolute `path` and a `sha256` checksum. Supply the approved 1024 × 1536 cleaned headless RGBA template and its matching PNG mask, where alpha zero marks editable pixels. The compositor pins the approved template checksums. Keep the templates, masks, registry, and user photos private.

The server sends one masked edit with SDK retries disabled. The template is the first image and the user photo is the second. The raw response is retained privately in the system temporary directory for diagnosis. Remove those diagnostic copies when they are no longer needed.

Local macOS Vision through Swift detects the donor jaw. The compositor translates it to the preset neck anchor at native scale and applies the preset extraction geometry. Fine, light, or long hair can still clip, and the neck join can show a tone difference. Out-of-frame or undetectable faces fail the attempt. The existing activation transaction runs only after the composite is saved.

This path requires the private assets and a macOS host with Swift and Vision. Linux deployments cannot run it as written. The ordinary generation path remains available with the experiment off.
