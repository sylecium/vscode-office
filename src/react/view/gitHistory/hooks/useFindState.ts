import { useCallback, useState } from 'react';

/** Barre de recherche dans la liste des commits. */
export function useFindState() {
    const [findOpen, setFindOpen] = useState(false);
    const [findMatchIndex, setFindMatchIndex] = useState<number | null>(null);

    const handleFindNavigate = useCallback((index: number | null) => {
        setFindMatchIndex(index);
    }, []);

    return { findOpen, setFindOpen, findMatchIndex, setFindMatchIndex, handleFindNavigate };
}
