export function cleanHlAsset(raw: string): string {
  let asset = raw.trim();
  if (asset.includes('/')) asset = asset.split('/')[0] ?? asset;
  asset = asset.replace(/\s*\([^)]*\)\s*$/, '').trim();
  asset = asset.replace(/^xyz:/i, '');
  if (asset.toUpperCase() === 'CL') asset = 'WTIOIL';
  return asset.toUpperCase();
}
