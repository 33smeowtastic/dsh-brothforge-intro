# Brothforge Workshop · Icosahedron Opening

[简体中文](README.zh-CN.md)

`@brothforge/dsh-intro` · Local open-source candidate v1.0.0 for DeepSeek Harness (DSH).

Hold the icosahedron to break it into a 140-shard ring and assemble the mechanical dial. The opening starts at the viewport center, then aligns with the rendered dial and its visible cards. The final lock sound and the deliberate card color inversion share one cue. The live dial retains its own palette. Replay or skip at any time.

## Build and install

```sh
npm ci
npm test
node <workshop-shell-source>/integration/stage-companion.mjs <workshop-shell.tgz> .
npm pack
```

Add the archive through the DSH plugin manager in an isolated Profile. DSH 0.2.2-rc.5 installs third-party bundles disabled. Select **Enable now** after installing. On activation, the bundle uses DSH's manager to install and enable the included Workshop Shell, or reuses the existing shell. The shell stays available when this bundle is disabled or removed. The bundle's native DSH configuration page remains available while enabled.

## License

Software is MIT. Names, marks, and branded visual assets have separate rights. See [LICENSE](LICENSE). The package bundles the Workshop dial artwork, generated mineral image, and the original [Manrope font license](licenses/Manrope-OFL.txt). Audio is synthesized locally.

Bundled images, artwork, branding and audio are not covered by MIT. See the bilingual [bundled asset terms](NOTICE.md).
