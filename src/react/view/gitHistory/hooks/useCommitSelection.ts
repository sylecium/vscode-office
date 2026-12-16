import { useCallback, useEffect, useRef, useState } from 'react';

/** Lignes sélectionnées du graphe, ligne qui a le focus et ancre des sélections par plage. */
export function useCommitSelection() {
    const [selectedIndices, setSelectedIndices] = useState<Set<number>>(() => new Set());
    const [focusIndex, setFocusIndex] = useState<number | null>(null);
    const selectionAnchorRef = useRef<number | null>(null);
    const selectedIndicesRef = useRef(selectedIndices);

    useEffect(() => {
        selectedIndicesRef.current = selectedIndices;
    }, [selectedIndices]);

    const clearSelection = useCallback(() => {
        setSelectedIndices(new Set());
        setFocusIndex(null);
        selectionAnchorRef.current = null;
    }, []);

    return {
        selectedIndices,
        setSelectedIndices,
        focusIndex,
        setFocusIndex,
        selectionAnchorRef,
        selectedIndicesRef,
        clearSelection,
    };
}
