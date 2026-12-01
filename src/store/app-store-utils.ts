import { Cozy, type Bounds, type CozyCanvas, type CozyManifest } from 'cozy-iiif';
import { reorder } from '@atlaskit/pragmatic-drag-and-drop/reorder';
import type { PhysicalScale, PhysicalSize, ReconstructionCanvas, SourceCanvas } from '@/types';
import type { MoveDirection } from './app-store';


/**                           **/
/** GENERAL PARSING HELPERS   **/
/**                           **/

// Parse a number string with '.' and ',' allowed as comma
export const parseNumber = (s: string): number | undefined => {
  const n = Number.parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

// Parse raw IIIF canvas JSON into a CozyCanvas
export const parseCanvas = (source: unknown): CozyCanvas => {
  const parsed = Cozy.parse(source);

  if (parsed.type !== 'canvas') {
    console.error(parsed);
    throw new Error('IIIF Canvas parse error');
  }

  return parsed.resource;
}

// Parse raw IIIF manifest JSON into a CozyManifest
export const parseManifest = (source: unknown): CozyManifest => {
  const parsed = Cozy.parse(source);

  if (parsed.type !== 'manifest') {
    console.error(parsed);
    throw new Error('IIIF Manifest parse error');
  }

  return parsed.resource;
}

// Serialize a canvas + (optional) region to a W3C Media Fragment string
export const toFragmentTarget = (canvas: CozyCanvas, bounds?: { x: number; y: number; w: number; h: number }) => {
  if (!bounds) return canvas.id;
  const x = Math.round(bounds.x);
  const y = Math.round(bounds.y);
  const w = Math.round(bounds.w);
  const h = Math.round(bounds.h);
  const isFullSize = x === 0 && y === 0 && w === canvas.width && h === canvas.height;
  return isFullSize ? canvas.id : `${canvas.id}#xywh=${x},${y},${w},${h}`;
}


/**                                  **/
/** SOURCE CANVAS-RELATED HELPERS    **/
/**                                  **/

const applySourceCanvasesPhysicalSizes = (
  reconstruction: ReconstructionCanvas[],
  sizes: Map<string, PhysicalSize>,
  physicalSizes: Map<string, PhysicalSize | undefined>,
): {
  reconstruction: ReconstructionCanvas[],
  sizes: Map<string, PhysicalSize>
} => {
  const ids = new Set(physicalSizes.keys());
  const updatedSizes = new Map(sizes);
  physicalSizes.forEach((size, id) => {
    if (size)
      updatedSizes.set(id, size);
    else
      updatedSizes.delete(id);
  });

  const updatedReconstruction = reconstruction.map(r => {
    if (r.type === 'original') {
      const size = physicalSizes.get(r.source.canvas.id);
      return ids.has(r.source.canvas.id) ? {
        ...r,
        physicalSize: size,
        source: { ...r.source, physicalSize: size }
      } : r;
    } else {
      const isAffected = r.sources.some(s => ids.has(s.canvas.id));
      return isAffected ? {
        ...r,
        sources: r.sources.map(source => {
          const size = physicalSizes.get(source.canvas.id);
          return ids.has(source.canvas.id) ? { ...source, physicalSize: size } : source;
        })
      } : r;
    }
  });

  return { sizes: updatedSizes, reconstruction: updatedReconstruction };
}

// Set the same physical size on a list of source canvases
export const setSourceCanvasesPhysicalSizes = (
  reconstruction: ReconstructionCanvas[],
  sizes: Map<string, PhysicalSize>,
  sourceCanvasIds: string[],
  size?: PhysicalSize,
): {
  reconstruction: ReconstructionCanvas[],
  sizes: Map<string, PhysicalSize>
} => {
  const physicalSizes = new Map(sourceCanvasIds.map(id => [id, size]));
  return applySourceCanvasesPhysicalSizes(reconstruction, sizes, physicalSizes);
}

// Set physical sizes on source canvases using a shared physical scale
export const setSourceCanvasesPhysicalSizesByScale = (
  reconstruction: ReconstructionCanvas[],
  sizes: Map<string, PhysicalSize>,
  canvases: CozyCanvas[],
  scale: PhysicalScale,
): {
  reconstruction: ReconstructionCanvas[],
  sizes: Map<string, PhysicalSize>
} => {
  const round = (n: number) => Math.round(1000 * n) / 1000;

  const physicalSizes = new Map(canvases.map(canvas => [canvas.id, {
    width: round(canvas.width * scale.unitsPerOSDUnit),
    height: round(canvas.height * scale.unitsPerOSDUnit),
    unit: scale.unit
  }]));

  return applySourceCanvasesPhysicalSizes(reconstruction, sizes, physicalSizes);
}

// Build a Map of canvasIds in reconstruction, by manifest ID
export const buildReconstructionSourceIndex = (
  reconstruction: ReconstructionCanvas[]
): Map<string, Set<string>> => reconstruction
  .reduce<Map<string, Set<string>>>((map, r) => {
    const sources = r.type === 'original' ? [r.source] : r.sources;
    
    sources.forEach(s => {
      const set = map.get(s.sourceManifestId) || new Set();
      set.add(s.canvas.id);
      map.set(s.sourceManifestId, set);
    });

    return map;
  }, new Map());


/**                                         **/
/** RECONSTRUCTION CANVAS-RELATED HELPERS   **/
/**                                         **/

// Computes a user-friendly 'empty' label for a new canvas
export const getEmptyCanvasLabel = (reconstruction: ReconstructionCanvas[]) => {
  const regex = /^New Composite( \((\d+)\))?$/;

  const numbers = reconstruction
    .map(rc => rc.label.match(regex))
    .filter(Boolean)
    .map(match => (match![2] ? parseInt(match![2]) : 0));

  if (numbers.length === 0) return 'New Composite';

  const max = Math.max(...numbers);
  return max === 0 ? 'New Composite (1)' : `New Composite (${max + 1})`;
}

// Append an empty canvas at the end of the reconstruction
export const appendEmptyCanvas = (
  reconstruction: ReconstructionCanvas[], 
  baseURI: string,
  fallbackWidth = 1000, 
  fallbackHeight = 1000
): ReconstructionCanvas[] => {
  const { width, height, physicalSize } = reconstruction.length > 0
    ? reconstruction[reconstruction.length - 1]
    : { width: fallbackWidth, height: fallbackHeight };

  return [
    ...reconstruction,
    {
      type: 'composite',
      id: `${baseURI}/canvas/${crypto.randomUUID()}`,
      label: getEmptyCanvasLabel(reconstruction),
      sources: [],
      width, 
      height,
      physicalSize
    }
  ]
}

// Resizses reconstruction canvas in px space, keeping physical size in sync 
export const setReconstructionCanvasPixelSize = (
  canvas: ReconstructionCanvas, 
  width: number, 
  height: number
): ReconstructionCanvas => {
  const round = (n: number) => Math.round(1000 * n) / 1000;

  const updated = { ...canvas, width, height };
  const { physicalSize: phys } = canvas;

  if (phys && canvas.width > 0 && canvas.height > 0) {
    updated.physicalSize = {
      ...phys,
      width: round(phys.width * width / canvas.width),
      height: round(phys.height * height / canvas.height)
    };
  }
  return updated;
}

// Resizes reconstronstruction canvas in pyhsical space, keeping px size in sync
export const setReconstructionCanvasPhysicalSize = (
  canvas: ReconstructionCanvas, 
  size?: PhysicalSize
): ReconstructionCanvas => {
  if (!size) {
    const { physicalSize, ...rest } = canvas;
    return rest;
  }

  const phys = canvas.physicalSize;
  const updated = { ...canvas, physicalSize: size };

  if (!phys || phys.unit !== size.unit || phys.width <= 0 || phys.height <= 0)
    return updated;

  updated.width = Math.round(canvas.width * size.width / phys.width);
  updated.height = Math.round(canvas.height * size.height / phys.height);
  return updated;
}

// Removes a reconstruction canvas from the reconstruction
export const removeCanvasFromReconstruction = (reconstruction: ReconstructionCanvas[], toRemove: string | string[]) => {
  const canvasIds = Array.isArray(toRemove) ? new Set(toRemove) : new Set([toRemove]);
  return reconstruction
    // Remove canvas at root level
    .filter(r => !canvasIds.has(r.id)) 
    // Remove canvas from composites
    .map(r => {
      if (r.type === 'original' || r.sources.every(r => !canvasIds.has(r.canvas.id))) {
        return r;
      } else {
        return {
          ...r,
          sources: r.sources.filter(s => !canvasIds.has(s.canvas.id))
        }
      }
    });
}

// Removes a source canvas from the reconstruction, also removing the affected 
// reconstruction canvas if its empty afterwards
export const removeSourceCanvasFromReconstruction = (
  reconstruction: ReconstructionCanvas[],
  toRemove: string | string[]
): ReconstructionCanvas[] => {
  const toRemoveIds = Array.isArray(toRemove) ? new Set(toRemove) : new Set([toRemove]);

  return reconstruction
    .filter(r => r.type !== 'original' || !toRemoveIds.has(r.source.canvas.id))
    .map(r => {
      if (r.type === 'original') return r;

      const isAffected = r.sources.some(s => toRemoveIds.has(s.canvas.id));
      return isAffected ? {
        ...r,
        sources: r.sources.filter(s => !toRemoveIds.has(s.canvas.id))
      } : r
    });
}

// Move index position of a reconstruction canvas
export const moveCanvas = (
  reconstruction: ReconstructionCanvas[],
  canvasId: string,
  direction: MoveDirection
): ReconstructionCanvas[] => {
  const startIndex = reconstruction.findIndex(r => r.id === canvasId);
  if (startIndex === -1) return reconstruction;

  const finishIndex =
    direction === 'top' ? 0 :
    direction === 'bottom' ? reconstruction.length - 1 :
    direction === 'up' ? startIndex - 1 :
    startIndex + 1;

  if (finishIndex === startIndex || finishIndex < 0 || finishIndex >= reconstruction.length)
    return reconstruction;

  return reorder({ list: reconstruction, startIndex, finishIndex });
}

// Move canvases to a specific index position
export const moveCanvasesToIndex = (
  reconstruction: ReconstructionCanvas[],
  canvasIds: string[],
  index: number
): ReconstructionCanvas[] => {
  const ids = new Set(canvasIds);
  const canvases = canvasIds
    .map(id => reconstruction.find(canvas => canvas.id === id)!).filter(Boolean);

  const targetIndex = Math.max(0, Math.min(index, reconstruction.length));

  const removedBeforeIndex = reconstruction
    .slice(0, targetIndex)
    .filter(canvas => ids.has(canvas.id))
    .length;

  const remaining = reconstruction.filter(canvas => !ids.has(canvas.id));
  const insertionIndex = targetIndex - removedBeforeIndex;

  return [
    ...remaining.slice(0, insertionIndex),
    ...canvases,
    ...remaining.slice(insertionIndex)
  ];
}

// Helper for `mergeInto`: rescale images to the new target canvas
const rescaleSourceCanvas = (source: SourceCanvas, factor: number): SourceCanvas => {
  const targetsByBody = new Map<object, Bounds>();

  source.canvas.images.forEach(image => {
    if (image.target) targetsByBody.set(image.source, image.target);
  });

  const rescaled = {
    ...source.canvas.source,
    items: source.canvas.source.items?.map(page => ({
      ...page,
      items: page.items?.map(annotation => {
        const bodies = Array.isArray(annotation.body) ? annotation.body : [annotation.body];

        const t = bodies
          .map(body => body && typeof body === 'object' ? targetsByBody.get(body) : undefined)
          .find(Boolean);

        return t ? {
          ...annotation,
          target: toFragmentTarget(source.canvas, { 
            x: t.x * factor, 
            y: t.y * factor,
            w: t.w * factor, 
            h: t.h * factor 
          })
        } : annotation;
      })
    }))
  };

  return {
    ...source,
    canvas: parseCanvas(rescaled)
  };
}

// Merge a list of reconstruction canvases, combining all source canvases
export const mergeInto = (
  toMerge: ReconstructionCanvas[], 
  current: ReconstructionCanvas[],
  baseURI: string
): ReconstructionCanvas[] => {
  if (toMerge.length < 2) return current;

  const [destination, ...others] = toMerge;
  
  const units = new Set(current.map(r => r.physicalSize?.unit).filter(Boolean));
  const usePhysicalSize = current.length > 0 &&
    units.size === 1 &&
    current.every(r => r.physicalSize);

  const getRescaleFactor = (from: ReconstructionCanvas, to: ReconstructionCanvas) => {
    if (!usePhysicalSize || !from.physicalSize || !to.physicalSize) return 1;

    const fromPxPerUnit = from.width / from.physicalSize.width;
    const toPxPerUnit = to.width / to.physicalSize.width;

    return toPxPerUnit / fromPxPerUnit;
  }

  const sourcesOf = (r: ReconstructionCanvas) =>
    r.type === 'original' ? [r.source] : r.sources;

  const sourcesToMerge = toMerge.flatMap(r => {
    const factor = getRescaleFactor(r, destination);
    return sourcesOf(r).map(source => rescaleSourceCanvas(source, factor));
  }, []);

  const annotationsToMerge = toMerge.flatMap(r => r.annotations ?? []);
    
  return removeCanvasFromReconstruction(current, others.map(r => r.id))
    .map(r => { 
      if (r.id === destination.id) {
        if (r.type === 'composite') {
          // Simple case - destination is already a composite
          return {
            ...r,
            sources: sourcesToMerge,
            annotations: annotationsToMerge
          };
        } else {
          return {
            type: 'composite',
            id: `${baseURI}/${crypto.randomUUID()}`,
            sources: sourcesToMerge,
            // Keep destination label and size
            label: r.label,
            width: r.width,
            height: r.height,
            physicalSize: r.physicalSize,
            annotations: annotationsToMerge
          }
        }
      } else {
        return r;
      }
    });
}
