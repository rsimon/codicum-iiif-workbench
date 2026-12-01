import { createContext, useContext, useMemo, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { CozyCanvas, CozyManifest } from 'cozy-iiif';
import { useAppStore } from '@/store/app-store';

export type BulkConflictStrategy = 'keep' | 'replace';

interface BulkSettingsContextValue {

  canvas: CozyCanvas;

  applyBulk: boolean;

  setApplyBulk: Dispatch<SetStateAction<boolean>>;

  bulkStrategy: BulkConflictStrategy;

  setBulkStrategy: Dispatch<SetStateAction<BulkConflictStrategy>>;

  allCanvases: CozyCanvas[];

  otherCanvases: CozyCanvas[];

  otherWithSize: CozyCanvas[];

  canvasesToResize: CozyCanvas[];

}

const BulkSettingsContext = createContext<BulkSettingsContextValue | undefined>(undefined);

interface BulkSettingsProviderProps {

  canvas: CozyCanvas;

  manifest: CozyManifest;

  children: ReactNode;

}

export const BulkSettingsProvider = (props: BulkSettingsProviderProps) => {
  const { canvas, manifest } = props;

  const sizes = useAppStore(state => state.sizes);

  const [applyBulk, setApplyBulk] = useState(false);
  const [bulkStrategy, setBulkStrategy] = useState<BulkConflictStrategy>('keep');

  // Shorthand
  const allCanvases = manifest.canvases;
  
  // Just the other canvases in the manifest, without this one
  const otherCanvases = useMemo(() => (
    allCanvases.filter(c => c.id !== canvas.id)
  ), [allCanvases, canvas.id]);

  // Other canvases that already have a physical size set
  const otherWithSize = useMemo(() => {
    return otherCanvases.filter(c => sizes.has(c.id));
  }, [otherCanvases, sizes]);

  const canvasesToResize = useMemo(() => (
    bulkStrategy === 'replace' 
      ? allCanvases
      : allCanvases.filter(c => c.id === canvas.id || !sizes.has(c.id))
  ), [canvas.id, bulkStrategy, allCanvases, sizes]);

  return (
    <BulkSettingsContext.Provider value={{
      canvas,
      applyBulk, 
      setApplyBulk,
      bulkStrategy,
      setBulkStrategy, 
      allCanvases, 
      otherCanvases, 
      otherWithSize,
      canvasesToResize
    }}>
      {props.children}
    </BulkSettingsContext.Provider>
  )
}

export const useBulkSettings = () => {
  const ctx = useContext(BulkSettingsContext);
  if (!ctx) throw new Error('useBulkSettings must be used within a BulkSettingsProvider');
  return ctx;
}