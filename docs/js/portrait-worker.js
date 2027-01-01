import { packGeometry, portraitMesh, restoreGeometry } from './portrait.js';

self.onmessage = ({ data }) => {
  const result = packGeometry(portraitMesh(restoreGeometry(data)));
  self.postMessage(result, [result.index.buffer, ...result.attributes.map((a) => a[1].buffer)]);
};
