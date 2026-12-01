import { createContext, useContext, useMemo, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { CozyCanvas, CozyManifest } from 'cozy-iiif';
import { useAppStore } from '@/store/app-store';

export type BulkConflictStrategy = 'keep' | 'replace';

interface BulkSettingsContextValue {

  canvas: CozyCanvas;

  applyBulk: boolean;

  setApplyBulk: Dispatch<SetStateAction<boolean>>;

  bulkStrategy: BulkConflictStrategy;

  setBulkStrategy: Dispatch<SetStateAction<BulkConflictStrategy>>;

  allMatchingCanvases: CozyCanvas[];

  otherMatchingCanvases: CozyCanvas[];

  otherMatchingWithSize: CozyCanvas[];

  canvasesToResize: CozyCanvas[];

}

const BulkSettingsContext = createContext<BulkSettingsContextValue | undefined>(undefined);

export const BulkSettingsProvider = ({ canvas, manifest, children }: { canvas: CozyCanvas, manifest: CozyManifest, children: React.ReactNode }) => {
  const sizes = useAppStore(state => state.sizes);

  const [applyBulk, setApplyBulk] = useState(false);
  const [bulkStrategy, setBulkStrategy] = useState<BulkConflictStrategy>('keep');
   
  // All canvases in the same manifest, incl. this canvas
  const allMatchingCanvases = useMemo(() => (
    manifest.canvases
  ), [manifest]);

  // Just the other matching canvases, without this one
  const otherMatchingCanvases = useMemo(() => (
    allMatchingCanvases.filter(c => c.id !== canvas.id)
  ), [allMatchingCanvases, canvas.id]);

  // Other matching canvases that already have a physical size set
  const otherMatchingWithSize = useMemo(() => {
    return otherMatchingCanvases.filter(c => sizes.has(c.id));
  }, [otherMatchingCanvases, sizes]);

  const canvasesToResize = useMemo(() => (
    bulkStrategy === 'replace' 
      ? allMatchingCanvases
      : allMatchingCanvases.filter(c => c.id === canvas.id || !sizes.has(c.id))
  ), [canvas.id, bulkStrategy, allMatchingCanvases, sizes]);

  return (
    <BulkSettingsContext.Provider value={{
      canvas,
      applyBulk, 
      setApplyBulk,
      bulkStrategy,
      setBulkStrategy, 
      allMatchingCanvases, 
      otherMatchingCanvases, 
      otherMatchingWithSize,
      canvasesToResize
    }}>
      {children}
    </BulkSettingsContext.Provider>
  )
}

export const useBulkSettings = () => {
  const ctx = useContext(BulkSettingsContext);
  if (!ctx) throw new Error('useBulkSettings must be used within a BulkSettingsProvider');
  return ctx;
}