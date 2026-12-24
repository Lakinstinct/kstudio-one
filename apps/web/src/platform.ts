import type { Platform } from '@kstudio/app';
import { removeBackgroundMODNet } from './engine/removeBackground';

/** Browser implementation of the Platform contract. Everything runs client-side. */
export const webPlatform: Platform = {
  kind: 'web',

  // MODNet int8 (ONNX Runtime Web) in a Web Worker. Best on portraits.
  removeBackground: (file, options) => removeBackgroundMODNet(file, options),

  async saveFile(suggestedName, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = suggestedName;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};
