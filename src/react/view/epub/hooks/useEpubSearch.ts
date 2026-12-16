import { RefObject, useCallback, useState } from 'react';
import type { Book } from 'epubjs';
import { searchEpubBook, SearchHit } from '../epubConfig';

/** Recherche plein texte dans le livre ouvert. */
export function useEpubSearch(bookRef: RefObject<Book | null>, onError: (message: string) => void) {
    const [searchQuery, setSearchQuery] = useState('');
    const [searching, setSearching] = useState(false);
    const [searchResults, setSearchResults] = useState<SearchHit[]>([]);
    const [searchResultProgress, setSearchResultProgress] = useState<Record<string, string>>({});

    const resetSearch = useCallback(() => {
        setSearchResults([]);
        setSearchResultProgress({});
        setSearchQuery('');
    }, []);

    const runSearch = useCallback(async () => {
        const book = bookRef.current;
        const query = searchQuery.trim();
        if (!book || !query) {
            setSearchResults([]);
            setSearchResultProgress({});
            return;
        }
        setSearching(true);
        try {
            const results = await searchEpubBook(book, query);
            setSearchResults(results);
            setSearchResultProgress(
                Object.fromEntries(
                    results.map((result) => [
                        result.cfi,
                        `${(book.locations.percentageFromCfi(result.cfi) * 100).toFixed(1)}%`,
                    ]),
                ),
            );
        } catch (e) {
            onError(e instanceof Error ? e.message : 'Search failed');
        } finally {
            setSearching(false);
        }
    }, [bookRef, onError, searchQuery]);

    return {
        searchQuery,
        setSearchQuery,
        searching,
        searchResults,
        searchResultProgress,
        runSearch,
        resetSearch,
    };
}
