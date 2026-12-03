import { useCallback, useEffect, useRef, useState } from 'react';
import { exportCanvasRangeAsPdf } from '@triiiceratops/plugin-pdf-export';

export const useExportPDF = () => {
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<Error | undefined>(undefined);

  const urlRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);

  const revoke = () => {
    if (!urlRef.current) return;
    URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      revoke();
    };
  }, []);

  const exportPDF = useCallback((manifest: any) => {
    setProcessing(true);
    setError(undefined);

    const canvases = manifest.items;

    exportCanvasRangeAsPdf({
      canvases, 
      startIndex: 0, 
      endIndex: canvases.length - 1,
      targetWidth: 1600,
      manifestId: manifest.id ?? manifest['@id'],
      manifestLabel: 'My object',
      // fontFamily: 'TimesRoman',
      coverSheet: undefined,
      getCanvasAnnotations: id => {
        const annotations = canvases.find((c: any) => c.id === id)?.annotations?.[0]?.items;
        return annotations ?? [];
      }
    }).then(result => {
      setProcessing(false);
      
      // TODO error handling
      console.log(result);
    });
  }, []);

  return { exportPDF, error, processing };
}