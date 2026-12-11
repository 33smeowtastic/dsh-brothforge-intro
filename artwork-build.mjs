import { readFile } from 'node:fs/promises';

const dialSvgPattern = /[\\/]assets[\\/](scale|mount|outer|middle|inner|face)\.svg$/;
function addMountRim(svg) {
  // The second contour is the inner aperture. Trace only the original outer edge.
  const edge = svg.match(/<path id="baseCut" d="(M [^"]+? Z) M 458\.00 275\.00 /u)?.[1];
  const markings = '<g data-base-ink="">';
  if (!edge || !svg.includes(markings)) throw Error('Workshop mount SVG geometry changed');
  const rim = '<path data-mount-rim="" d="' + edge +
    '" fill="none" stroke="var(--bfs-card-dark-line, #707276)" stroke-width="1" vector-effect="non-scaling-stroke" stroke-linejoin="round" pointer-events="none"/>';
  return svg.replace(markings, () => rim + '\n\n  ' + markings);
}

export const dialArtworkAsset = {
  name: 'brothforge-dial-artwork',
  setup(build) {
    build.onLoad({ filter: dialSvgPattern, namespace: 'file' }, async ({ path }) => {
      const [, layer] = path.match(dialSvgPattern);
      let svg = (await readFile(path, 'utf8'))
        .replaceAll('fill="#8fc729"', layer === 'face'
          ? 'fill="var(--secondary-accent, #ebbc63)"'
          : 'fill="var(--accent, #8fc729)"');
      if (layer === 'middle') {
        const primary = 'var(--accent, #bff55c)';
        const secondary = 'var(--secondary-accent, #ebbc63)';
        svg = svg
          .replace('stop-color="#619d9b"', `stop-color="${secondary}"`)
          .replace('stop-color="#d9d5a8"', `stop-color="${primary}"`)
          .replace('stop-color="#dfbf90"', `stop-color="${secondary}"`)
          .replace('fill="#ecdbbd"', `fill="${secondary}"`)
          .replace('fill="#a1c5bb"', `fill="${primary}"`);
      } else if (layer === 'mount') {
        svg = addMountRim(svg)
          .replace('stop-color="#1e2426"', 'stop-color="#242424"')
          .replace('stop-color="#171c1e"', 'stop-color="#1c1c1c"')
          .replace('stop-color="#121618"', 'stop-color="#161616"')
          .replaceAll('fill="#dbe3da"', 'fill="var(--accent, #dbe3da)"')
          .replace(/(<circle cx="(?:467\.29|474\.41)"[^>]* stroke=)"#8c9a92"/g,
            '$1"color-mix(in srgb, var(--accent, #8c9a92) 50%, #8c9a92)"');
      } else if (layer === 'face') {
        svg = svg.replace('stop-color="#f6f6f0"', 'stop-color="#f0f1ea"')
          .replace('fill="#d9dfd8"', 'fill="var(--accent, #d9dfd8)"');
      }
      return { contents: svg, loader: 'text' };
    });
  },
};
