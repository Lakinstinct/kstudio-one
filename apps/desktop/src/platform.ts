import { save } from '@tauri-apps/plugin-dialog';
import { writeFile } from '@tauri-apps/plugin-fs';
import { removeBackgroundStub, type Platform } from '@kstudio/app';

/** Tauri implementation of the Platform contract (Windows 10/11, WebView2). */
export const desktopPlatform: Platform = {
  kind: 'desktop',

  // TODO(ML): call the native model instead of the stub:
  //   import { invoke } from '@tauri-apps/api/core';
  //   const png = await invoke<number[]>('remove_background', { bytes: [...new Uint8Array(await file.arrayBuffer())] });
  //   return new Blob([new Uint8Array(png)], { type: 'image/png' });
  // (add the `remove_background` command in src-tauri/src/lib.rs and register it in generate_handler!)
  removeBackground: (file, options) => removeBackgroundStub(file, options),

  async saveFile(suggestedName, blob) {
    const ext = suggestedName.includes('.') ? suggestedName.split('.').pop() : undefined;
    const path = await save({
      defaultPath: suggestedName,
      filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : undefined,
    });
    if (!path) return; // user cancelled
    await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  },
};
