/** Re-export shared static handler (journal server/serveStatic.ts). */
export {
  prepareProdHtml,
  resolveDistSafePath,
  createDistStaticHandler,
  isBlockedDevAssetPath,
} from '../../../server/serveStatic.ts';
