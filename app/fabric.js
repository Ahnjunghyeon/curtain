export const foldCount = 12;

export function paintFolds(pleats, { width, height, edge, progress, lag }) {
  const start = Math.max(0, edge);
  const span = Math.max(1, width - start);
  const bunching = (1 - progress) ** 1.5;
  const sourceWidth = width / foldCount;
  let position = start;
  let sum = 0;
  const weights = [];
  for (let i = 0; i < foldCount; i++) {
    const wave = Math.cos(i * 2.4 - progress * 6 + lag / 32);
    const weight = 1 + bunching * (.38 - i * .025) * wave;
    weights.push(weight);
    sum += weight;
  }
  for (let i = 0; i < foldCount; i++) {
    const section = span * weights[i] / sum;
    const drift = lag * (1 - i / foldCount) ** 2;
    const shear = drift / Math.max(1, height);
    const fold = pleats[i];
    fold.style.transform = 'matrix(' + [
      (section + 1.5 + Math.abs(drift) * .15) / sourceWidth,
      0, shear, 1, position - drift / 2, 0,
    ].join(',') + ')';
    fold.style.setProperty('--fold-light', (bunching * .22 + Math.min(.09, Math.abs(lag) / 500)).toFixed(3));
    position += section;
  }
}
