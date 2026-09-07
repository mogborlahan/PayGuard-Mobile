import {useCallback, useRef, useState} from 'react';

/**
 * useSnapStrip — measured "scroll snap" for horizontal ScrollViews.
 *
 * React Native's snapToInterval only works for evenly-spaced, fixed-width
 * items. Most strips in this app (filter tabs, chips) have variable widths,
 * so this hook measures each child's layout position and turns those into
 * precise snapToOffsets. It also computes the trailing padding needed for the
 * LAST item to snap fully into view (same trick carousels use with
 * snapToAlignment="start").
 *
 * Usage:
 *   const snap = useSnapStrip();
 *   <ScrollView horizontal {...snap.snapProps}
 *     onLayout={e => snap.setViewport(e.nativeEvent.layout.width)}
 *     contentContainerStyle={[styles.row, {paddingRight: snap.contentPad}]}>
 *     {items.map(item => (
 *       <TouchableOpacity key={item}
 *         onLayout={e => snap.registerItem(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
 *         ... />
 *     ))}
 *   </ScrollView>
 *
 * @param basePad the strip's existing contentContainer paddingRight (px) — kept
 *   when the content fits the viewport; replaced by the snap padding otherwise.
 */
export function useSnapStrip(basePad = 0) {
  const items = useRef<Array<{x: number; w: number}>>([]);
  const viewportRef = useRef(0);
  const [snap, setSnap] = useState<{offsets: number[]; contentPad: number}>({offsets: [], contentPad: basePad});

  const recompute = useCallback(() => {
    if (items.current.length === 0) return;
    const offsets = items.current.map(i => i.x).sort((a, b) => a - b);
    const last = items.current.reduce((m, i) => (i.x > m.x ? i : m), {x: -1, w: 0});
    const viewport = viewportRef.current;
    // Only extend the padding when the content actually overflows the viewport;
    // otherwise keep the strip's natural spacing so short rows don't become
    // artificially scrollable just to "snap" the last (already visible) item.
    const overflow = viewport > 0 && last.x + last.w + basePad > viewport;
    setSnap({
      offsets,
      contentPad: overflow ? Math.max(basePad, viewport - last.w) : basePad,
    });
  }, [basePad]);

  const registerItem = useCallback((x: number, w: number) => {
    if (items.current.some(i => Math.abs(i.x - x) < 0.5 && Math.abs(i.w - w) < 0.5)) return;
    items.current.push({x, w});
    recompute();
  }, [recompute]);

  const setViewport = useCallback((w: number) => {
    viewportRef.current = w;
    recompute();
  }, [recompute]);

  return {
    registerItem,
    setViewport,
    snapProps: {
      snapToOffsets: snap.offsets,
      snapToAlignment: 'start' as const,
      decelerationRate: 'fast' as const,
    },
    contentPad: snap.contentPad,
  };
}