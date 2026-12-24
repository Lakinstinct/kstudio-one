import { useCallback, useEffect, useReducer, useRef } from 'react';
import { loadImage, messageOf } from '../../lib/files';
import { usePlatform } from '../../platform/types';
import { NO_PREVIEW, validateFiles } from './validate';
import { S } from './strings';
import { loadSettings } from '../../lib/settings';
import { DEFAULT_EDIT, withDefaults, canRun, initialState, type BgItem, type BgState, type EditSettings } from './types';

type Action =
  | { type: 'ADD'; items: BgItem[]; notice: string }
  | { type: 'NOTICE'; notice: string }
  | { type: 'READY'; id: string }
  | { type: 'FAIL'; id: string; error: string }
  | { type: 'REMOVE'; id: string }
  | { type: 'CLEAR' }
  | { type: 'START' }
  | { type: 'PROGRESS'; progress: number }
  | { type: 'RESULT'; id: string; blob: Blob; url: string }
  | { type: 'ITEM_ERROR'; id: string; error: string }
  | { type: 'FINISH' }
  | { type: 'CANCEL' }
  | { type: 'SELECT'; index: number }
  | { type: 'EDIT'; patch: Partial<EditSettings> }
  | { type: 'BACK_TO_SELECT' }
  | { type: 'RESET' };

const patchItem = (items: BgItem[], id: string, patch: Partial<BgItem>): BgItem[] => items.map((i) => (i.id === id ? { ...i, ...patch } : i));
const withoutResult = (i: BgItem): BgItem => {
  const { resultBlob: _b, resultUrl: _u, error: _e, ...rest } = i;
  return { ...rest, state: i.state === 'error' ? 'error' : 'ready' };
};

function reducer(s: BgState, a: Action): BgState {
  switch (a.type) {
    case 'ADD':
      return { ...s, items: [...s.items, ...a.items], notice: a.notice };
    case 'NOTICE':
      return { ...s, notice: a.notice };
    case 'READY':
      return { ...s, items: patchItem(s.items, a.id, { state: 'ready' }) };
    case 'FAIL':
      return { ...s, items: patchItem(s.items, a.id, { state: 'error', error: a.error }) };
    case 'REMOVE':
      return { ...s, items: s.items.filter((i) => i.id !== a.id), notice: '' };
    case 'CLEAR':
      return { ...s, items: [], notice: '' };
    case 'START':
      return { ...s, phase: 'working', progress: 0, notice: '' };
    case 'PROGRESS':
      return { ...s, progress: a.progress };
    case 'RESULT':
      return { ...s, items: patchItem(s.items, a.id, { state: 'done', resultBlob: a.blob, resultUrl: a.url, error: undefined }) };
    case 'ITEM_ERROR':
      return { ...s, items: patchItem(s.items, a.id, { state: 'error', error: a.error }) };
    case 'FINISH': {
      const first = s.items.findIndex((i) => i.state === 'done');
      if (first < 0) {
        return { ...s, phase: 'select', notice: S.noResults, items: s.items.map((i) => ({ ...i, state: 'ready' as const, error: undefined })) };
      }
      return { ...s, phase: 'done', current: first };
    }
    case 'CANCEL':
    case 'BACK_TO_SELECT':
      return { ...s, phase: 'select', progress: 0, notice: '', items: s.items.map(withoutResult) };
    case 'SELECT':
      return { ...s, current: a.index };
    case 'EDIT':
      return { ...s, edit: { ...s.edit, ...a.patch } };
    case 'RESET':
      return { ...initialState, edit: withDefaults(loadSettings().mod.bg) };
  }
}

let nextId = 0;
const makeItem = (file: File): BgItem => ({
  id: `img-${++nextId}`,
  file,
  name: file.name,
  bytes: file.size,
  previewUrl: NO_PREVIEW.test(file.name) ? null : URL.createObjectURL(file),
  state: 'loading',
});

const revokeOriginal = (i: BgItem): void => {
  if (i.previewUrl) URL.revokeObjectURL(i.previewUrl);
};
const revokeResult = (i: BgItem): void => {
  if (i.resultUrl) URL.revokeObjectURL(i.resultUrl);
};

export function useBgRemoval() {
  const platform = usePlatform();
  const [state, dispatch] = useReducer(reducer, { ...initialState, edit: withDefaults(loadSettings().mod.bg) });
  const latest = useRef(state);
  latest.current = state;
  const abort = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      abort.current?.abort();
      latest.current.items.forEach((i) => {
        revokeOriginal(i);
        revokeResult(i);
      });
    },
    [],
  );

  const addFiles = useCallback((files: File[]) => {
    const { accepted, notice } = validateFiles(files, latest.current.items.length);
    const items = accepted.map(makeItem);
    dispatch({ type: 'ADD', items, notice });
    for (const item of items) {
      if (!item.previewUrl) {
        // HEIC/TIFF: no browser preview. The native decoder (desktop) or a worker handles them at run time.
        queueMicrotask(() => dispatch({ type: 'READY', id: item.id }));
      } else {
        loadImage(item.previewUrl).then(
          () => dispatch({ type: 'READY', id: item.id }),
          (e: unknown) => dispatch({ type: 'FAIL', id: item.id, error: messageOf(e, 'The image could not be read.') }),
        );
      }
    }
  }, []);

  const removeItem = useCallback((id: string) => {
    const item = latest.current.items.find((i) => i.id === id);
    if (item) {
      revokeOriginal(item);
      revokeResult(item);
    }
    dispatch({ type: 'REMOVE', id });
  }, []);

  const clear = useCallback(() => {
    latest.current.items.forEach((i) => {
      revokeOriginal(i);
      revokeResult(i);
    });
    dispatch({ type: 'CLEAR' });
  }, []);

  const run = useCallback(async () => {
    const { items } = latest.current;
    if (!canRun(items)) return; // belt and braces: the button is disabled too
    const ac = new AbortController();
    abort.current = ac;
    dispatch({ type: 'START' });
    let finished = 0;
    for (const item of items) {
      if (ac.signal.aborted) break;
      try {
        const blob = await platform.removeBackground(item.file, { signal: ac.signal });
        dispatch({ type: 'RESULT', id: item.id, blob, url: URL.createObjectURL(blob) });
      } catch (e) {
        if (ac.signal.aborted) break;
        dispatch({ type: 'ITEM_ERROR', id: item.id, error: messageOf(e, 'The background could not be removed.') });
      }
      finished += 1;
      dispatch({ type: 'PROGRESS', progress: finished });
    }
    if (ac.signal.aborted) {
      latest.current.items.forEach(revokeResult);
      dispatch({ type: 'CANCEL' });
    } else {
      dispatch({ type: 'FINISH' });
    }
  }, [platform]);

  const cancel = useCallback(() => abort.current?.abort(), []);

  const backToSelect = useCallback(() => {
    latest.current.items.forEach(revokeResult);
    dispatch({ type: 'BACK_TO_SELECT' });
  }, []);

  const startOver = useCallback(() => {
    clear();
    dispatch({ type: 'RESET' });
  }, [clear]);

  return {
    state,
    addFiles,
    removeItem,
    clear,
    run,
    cancel,
    backToSelect,
    startOver,
    select: useCallback((index: number) => dispatch({ type: 'SELECT', index }), []),
    edit: useCallback((patch: Partial<EditSettings>) => dispatch({ type: 'EDIT', patch }), []),
    setNotice: useCallback((notice: string) => dispatch({ type: 'NOTICE', notice }), []),
  };
}

export type BgController = ReturnType<typeof useBgRemoval>;
