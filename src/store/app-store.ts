import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { CozyCanvas, CozyManifest } from 'cozy-iiif';
import type { PhysicalSize, ReconstructionCanvas, SourceManifest } from '@/types';
import {
  appendEmptyCanvas,
  buildReconstructionSourceIndex,
  mergeInto,
  moveCanvas,
  moveCanvasesToIndex,
  parseCanvas,
  parseManifest,
  removeCanvasFromReconstruction,
  removeSourceCanvasFromReconstruction,
  setReconstructionCanvasPixelSize,
  setReconstructionCanvasPhysicalSize,
  setSourceCanvasesPhysicalSize,
  setSourceCanvasesPhysicalSizes,
  scaleSourceCanvasesPhysicalSizes
} from './app-store-utils';

interface AppStore {
  baseURI: string;

  sources: SourceManifest[];

  // Physical sizes by canvas ID
  sizes: Map<string, PhysicalSize>;

  reconstruction: ReconstructionCanvas[];

  // Actions: sources
  addSource: (url: string, manifest: CozyManifest) => void;
  addSourceCanvasToReconstruction: (sourceId: string, canvas: CozyCanvas) => void;
  addSourceCanvasesToReconstruction: (sources: { sourceId: string, canvas: CozyCanvas}[]) => void;
  removeAllSources: () => void;
  removeSource: (manifestId: string) => void;
  removeSourceCanvasFromReconstruction: (sourceId: string) => void;
  removeSourceCanvasesFromReconstruction: (sourceIds: string[]) => void;

  // Actions: reconstruction
  appendEmptyCanvas: (width?: number, height?: number) => void;
  duplicateCanvas: (canvasId: string) => void;
  mergeCanvases: (toMerge: ReconstructionCanvas[]) => void;
  moveCanvas: (canvasId: string, direction: MoveDirection) => void;
  moveCanvasesToIndex: (canvasIds: string[], index: number) => void;
  removeCanvasFromReconstruction: (canvasId: string) => void;
  removeCanvasesFromReconstruction: (canvasIds: string[]) => void;
  renameCanvas: (canvasId: string, label: string) => void;
  resizeCanvas: (canvasId: string, width: number, height: number) => void;
  updateReconstruction: (updated: ReconstructionCanvas[]) => void;

  // Actions: combined
  setSourcePhysicalSize: (sourceCanvasId: string, size?: PhysicalSize) => void;
  setSourcesPhysicalSize: (sourceCanvasIds: string[], size?: PhysicalSize) => void;
  setSourcesPhysicalSizeByScale: (sourceCanvas: CozyCanvas, targetCanvases: CozyCanvas[], size: PhysicalSize) => void;
  setReconstructionPhysicalSize: (canvasId: string, size?: PhysicalSize) => void;
  resetAll: () => void;
  loadProject: (sources: SourceManifest[], reconstruction: ReconstructionCanvas[]) => void;
}

export type MoveDirection = 'up' | 'down' | 'top' | 'bottom';

export const useAppStore = create<AppStore>()(
  persist(
    set => ({

      baseURI: `${window.location.origin}/manifest/0001`,
    
      sources: [],

      reconstruction: [],

      sizes: new Map(),

      addSource: (url, manifest) => set(({ sources }) => {
        // Check if already added
        if (sources.some(s => s.url === url)) return {};
        return {
          sources: [...sources, { url, manifest }]
        };
      }),

      addSourceCanvasToReconstruction: (sourceId, canvas) => set(({ reconstruction, sizes, baseURI }) => {
        const lookup = buildReconstructionSourceIndex(reconstruction);

        // Don't re-add
        if (lookup.get(sourceId)?.has(canvas.id)) return {};

        return {
          reconstruction: [
            ...reconstruction, 
            {
              type: 'original',
              // Even 'original' canvases get a new ID assigned, so we a) can 
              // easily support duplicate imports, b) are not sloppy regarding
              // the semantics of the ID (we are creating a derivative after all!)
              id: `${baseURI}/canvas/${crypto.randomUUID()}`,
              label: canvas.getLabel(),
              width: canvas.width,
              height: canvas.height,
              physicalSize: sizes.get(canvas.id),
              source: {
                instanceId: crypto.randomUUID(),
                sourceManifestId: sourceId,
                canvas,
                physicalSize: sizes.get(canvas.id)
              }
            }
          ]
        };
      }),

      addSourceCanvasesToReconstruction: sources => set(({ reconstruction, sizes, baseURI }) => {
        const lookup = buildReconstructionSourceIndex(reconstruction);

        const toAdd = sources.filter(({ sourceId, canvas }) => {
          return !(lookup.get(sourceId)?.has(canvas.id));
        });
        if (toAdd.length === 0) return {};

        return {
          reconstruction: [
            ...reconstruction,
            ...toAdd.map(s => ({
              type: 'original' as const,
              id: `${baseURI}/canvas/${crypto.randomUUID()}`,
              label: s.canvas.getLabel(),
              width: s.canvas.width,
              height: s.canvas.height,
              physicalSize: sizes.get(s.canvas.id),
              source: {
                instanceId: crypto.randomUUID(),
                sourceManifestId: s.sourceId,
                canvas: s.canvas,
                physicalSize: sizes.get(s.canvas.id)
              }
            }))
          ]
        }
      }),

      removeAllSources: () => set({ sources: [] }),

      removeSource: manifestId => set(({ sources }) => ({
        sources: sources.filter(s => s.manifest.id !== manifestId)
      })),

      removeSourceCanvasFromReconstruction: (sourceId: string) => set(({ reconstruction }) => ({
        reconstruction: removeSourceCanvasFromReconstruction(reconstruction, sourceId)
      })),

      removeSourceCanvasesFromReconstruction: (sourceIds: string[]) => set(({ reconstruction }) => ({
        reconstruction: removeSourceCanvasFromReconstruction(reconstruction, sourceIds)
      })),

      appendEmptyCanvas: (fallbackWidth = 2000, fallbackHeight = 3000) => set(({ baseURI, reconstruction }) => ({
        reconstruction: appendEmptyCanvas(reconstruction, baseURI, fallbackWidth, fallbackHeight)
      })),

      duplicateCanvas: canvasId => set(({ reconstruction, baseURI }) => {
        const index = reconstruction.findIndex(c => c.id === canvasId);
        if (index === -1) return {};

        const toDuplicate = reconstruction[index];

        const duplicate: ReconstructionCanvas = {
          ...toDuplicate,
          id: `${baseURI}/${crypto.randomUUID()}`,
          label: `${toDuplicate.label} (copy)`,
        };

        // Duplicates need new instance IDs for their source
        // canvases, so view transitions keep working!
        if (duplicate.type === 'original') {
          duplicate.source = {
            ...duplicate.source,
            instanceId: crypto.randomUUID()
          }
        } else {
          duplicate.sources = duplicate.sources.map(s => ({
            ...s,
            instanceId: crypto.randomUUID()
          }));
        }

        const updatedReconstruction = [...reconstruction];
        updatedReconstruction.splice(index + 1, 0, duplicate);

        return { reconstruction: updatedReconstruction };
      }),

      mergeCanvases: toMerge => set(({ baseURI, reconstruction  }) => ({
        reconstruction: mergeInto(toMerge, reconstruction, baseURI)
      })),

      moveCanvas: (canvasId, direction) => set(({ reconstruction }) => ({
        reconstruction: moveCanvas(reconstruction, canvasId, direction)
      })),

      moveCanvasesToIndex: (canvasIds, index) => set(({ reconstruction }) => ({
        reconstruction: moveCanvasesToIndex(reconstruction, canvasIds, index)
      })),

      removeCanvasFromReconstruction: canvasId => set(({ reconstruction }) => ({
        reconstruction: removeCanvasFromReconstruction(reconstruction, canvasId)
      })),

      removeCanvasesFromReconstruction: canvasIds => set(({ reconstruction }) => ({
        reconstruction: removeCanvasFromReconstruction(reconstruction, canvasIds)
      })),

      renameCanvas: (canvasId, label) => set(({ reconstruction }) => ({
        reconstruction: reconstruction.map(r => r.id === canvasId ? {
          ...r, label
        } : r)
      })),
      
      resizeCanvas: (canvasId, width, height) => set(({ reconstruction }) => ({
        reconstruction: reconstruction.map(r => r.id === canvasId ? setReconstructionCanvasPixelSize(r, width, height) : r)
      })),

      updateReconstruction: reconstruction => set({ reconstruction }),
      
      setSourcePhysicalSize: (sourceCanvasId, size) => set(({ reconstruction, sizes }) => 
        setSourceCanvasesPhysicalSize(reconstruction, sizes, [sourceCanvasId], size)
      ),

      setSourcesPhysicalSize: (sourceCanvasIds, size) => set(({ reconstruction, sizes }) =>
        sourceCanvasIds.length === 0
          ? {}
          : setSourceCanvasesPhysicalSize(reconstruction, sizes, sourceCanvasIds, size)
      ),

      setSourcesPhysicalSizeByScale: (sourceCanvas, targetCanvases, size) => set(({ reconstruction, sizes }) =>
        setSourceCanvasesPhysicalSizes(
          reconstruction,
          sizes,
          scaleSourceCanvasesPhysicalSizes(sourceCanvas, targetCanvases, size)
        )
      ),

      setReconstructionPhysicalSize: (canvasId, size) => set(({ reconstruction }) => ({
        reconstruction: reconstruction.map(r => r.id === canvasId ? setReconstructionCanvasPhysicalSize(r, size) : r)
      })),

      resetAll: () => set(() => ({
        reconstruction: [],
        sources: [],
        sizes: new Map()
      })),

      loadProject: (sources, reconstruction) => set(() => {
        // Update physical sizes map for each reconstruction canvas
        // loaded from manifest
        const sizes = new Map();

        reconstruction.forEach(rc => {
          if (rc.physicalSize) sizes.set(rc.id, rc.physicalSize)
        });
        
        return {
          sources, reconstruction, sizes
        }
      })
    }), {
      name: 'iiif-workbench-state',
      version: 2,
      storage: createJSONStorage(() => localStorage),

      partialize: state => ({
        ...state,

        sizes: Array.from(state.sizes.entries()),

        sources: state.sources.map(s => ({
          ...s,
          manifest: s.manifest.source
        })),

        reconstruction: state.reconstruction.map(r => r.type === 'original' ? {
          ...r,
          source: {
            ...r.source,
            canvas: r.source.canvas.source
          }
        } : {
          ...r,
          sources: r.sources.map(s => ({
            ...s,
            canvas: s.canvas.source
          }))
        })
      }),

      merge: (persisted: any, current: AppStore) => {
        if (!persisted) return current;

        return {
          ...current,
          ...persisted,

          sizes: new Map(persisted.sizes ?? []),

          sources: (persisted.sources ?? []).map((s: any) => ({
            url: s.url,
            manifest: parseManifest(s.manifest)
          })),

          reconstruction: (persisted.reconstruction ?? []).map((r: any) => r.type === 'original' ? {
            ...r,
            source: {
              ...r.source,
              canvas: parseCanvas(r.source.canvas)
            }
          } : {
            ...r,
            sources: r.sources.map((s: any) => ({
              ...s,
              canvas: parseCanvas(s.canvas)
            }))
          })
        }
      }
    }
  )
);