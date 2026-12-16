import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { Book, NavItem, Rendition } from 'epubjs';
import { handler } from '../../../util/vscode';
import { loadOfficeBuffer } from '../../../util/loadOfficeContent';
import {
    applyEpubTheme,
    bindReaderMetaKeyRelay,
    buildTocPageMap,
    ensureLocations,
    EpubSettings,
    getNavItem,
    loadEpubBook,
    resolveEpubAuthor,
} from '../epubConfig';

export type SidebarTab = 'toc' | 'search' | 'info' | 'settings';

const WHEEL_NAV_INTERVAL_MS = 320;

export interface BookMeta {
    title: string;
    author: string;
    description: string;
    series?: string;
    seriesIndex?: string;
    coverUrl: string | null;
}

interface EpubReaderOptions {
    appRef: RefObject<HTMLDivElement | null>;
    readerRef: RefObject<HTMLDivElement | null>;
    bookRef: RefObject<Book | null>;
    renditionRef: RefObject<Rendition | null>;
    settingsRef: RefObject<EpubSettings>;
    sidebarTab: SidebarTab;
    resetSettings: () => void;
    resetSearch: () => void;
    onOpenSidebar: () => void;
    setError: (message: string | null) => void;
}

/** Chargement du livre, rendu epub.js, navigation (pages, sommaire, emplacements) et raccourcis clavier. */
export function useEpubReader({
    appRef,
    readerRef,
    bookRef,
    renditionRef,
    settingsRef,
    sidebarTab,
    resetSettings,
    resetSearch,
    onOpenSidebar,
    setError,
}: EpubReaderOptions) {
    const wheelNavLockRef = useRef(0);

    const [loading, setLoading] = useState(false);
    const [meta, setMeta] = useState<BookMeta | null>(null);
    const [toc, setToc] = useState<NavItem[]>([]);
    const [tocPageByHref, setTocPageByHref] = useState<Record<string, number>>({});
    const [activeTocHref, setActiveTocHref] = useState<string | null>(null);
    const [locationCurrent, setLocationCurrent] = useState(0);
    const [locationTotal, setLocationTotal] = useState(0);
    const [locationDraft, setLocationDraft] = useState('');
    const [atStart, setAtStart] = useState(true);
    const [atEnd, setAtEnd] = useState(false);
    const [bookReady, setBookReady] = useState(false);

    const destroyBook = useCallback(() => {
        renditionRef.current?.destroy();
        renditionRef.current = null;
        bookRef.current?.destroy();
        bookRef.current = null;
        if (readerRef.current) {
            readerRef.current.innerHTML = '';
        }
        setBookReady(false);
        setMeta(null);
        setToc([]);
        setTocPageByHref({});
        setActiveTocHref(null);
        setLocationCurrent(0);
        setLocationTotal(0);
        setLocationDraft('');
        resetSearch();
    }, [bookRef, readerRef, renditionRef, resetSearch]);

    const handleReaderWheel = useCallback((rendition: Rendition, e: WheelEvent) => {
        e.preventDefault();
        const now = Date.now();
        if (now - wheelNavLockRef.current < WHEEL_NAV_INTERVAL_MS) {
            return;
        }
        wheelNavLockRef.current = now;
        if (e.deltaY > 0) {
            rendition.next();
        } else if (e.deltaY < 0) {
            rendition.prev();
        }
    }, []);

    const bindWheel = useCallback((rendition: Rendition) => {
        rendition.hooks.content.register(contents => {
            applyEpubTheme(rendition, settingsRef.current, appRef.current);
            const doc = contents.document;
            if (doc) {
                bindReaderMetaKeyRelay(doc);
                doc.onwheel = (e: WheelEvent) => handleReaderWheel(rendition, e);
            }
        });
    }, [appRef, handleReaderWheel, settingsRef]);

    const onRelocated = useCallback((location: {
        start: { cfi: string; href: string; location?: number; percentage?: number };
        atStart?: boolean;
        atEnd?: boolean;
    }) => {
        const book = bookRef.current;
        const rendition = renditionRef.current;
        if (!book || !rendition) {
            return;
        }

        const navItem = getNavItem(book, location, false) || getNavItem(book, location, true);
        setActiveTocHref(navItem?.href ?? null);

        const current = location.start.location ?? 0;
        const total = book.locations.length();
        setLocationCurrent(current);
        setLocationTotal(total);
        setLocationDraft(String(current));

        setAtStart(!!location.atStart);
        setAtEnd(!!location.atEnd);
        localStorage.setItem(`${book.key()}:pos`, location.start.cfi);
    }, [bookRef, renditionRef]);

    const resetAllSettings = useCallback(() => {
        resetSettings();
        const rendition = renditionRef.current;
        if (!rendition) {
            return;
        }
        const location = rendition.location;
        if (location?.start) {
            onRelocated(location);
        }
        const cfi = location?.start?.cfi;
        if (cfi) {
            rendition.display(cfi).catch(() => undefined);
        }
    }, [onRelocated, renditionRef, resetSettings]);

    const bindRendition = useCallback((rendition: Rendition) => {
        bindWheel(rendition);
        rendition.on('relocated', onRelocated);
        rendition.on('keyup', (event: KeyboardEvent) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                rendition.prev();
            } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                rendition.next();
            }
        });
        rendition.on('click', (event: MouseEvent) => {
            try {
                const target = event.target as HTMLElement;
                if (target.tagName.toLowerCase() === 'a') {
                    return;
                }
                if (target.parentElement?.tagName.toLowerCase() === 'a') {
                    return;
                }
                const manager = (rendition as unknown as { manager: unknown }).manager as { container?: HTMLElement; getContents?: () => { window: Window }[] };
                const container = manager.container;
                if (!container) {
                    return;
                }
                const x = event.pageX - container.scrollLeft;
                if (x > container.clientWidth - 20) {
                    event.preventDefault();
                    onOpenSidebar();
                }
            } catch {
                // ignore click routing errors
            }
        });
        rendition.on('displayError', (_err: Error) => {
            setError('Failed to render EPUB page');
        });
    }, [bindWheel, onRelocated, onOpenSidebar, setError]);

    const loadDocument = useCallback(async (payload: { path?: string; buffer?: number[]; error?: string }) => {
        const host = readerRef.current;
        if (!host) {
            return;
        }

        setLoading(true);
        setError(null);
        destroyBook();

        try {
            const buffer = await loadOfficeBuffer(payload);
            const book = await loadEpubBook(buffer);
            bookRef.current = book;

            const [metadata, navigation, coverUrl] = await Promise.all([
                book.loaded.metadata,
                book.loaded.navigation,
                book.coverUrl(),
            ]);

            const metaRecord = metadata as unknown as Record<string, string | undefined>;
            setMeta({
                title: metadata.title?.trim() || 'Untitled',
                author: resolveEpubAuthor(metadata.creator),
                description: metadata.description || '',
                series: metaRecord.series?.trim(),
                seriesIndex: metaRecord.seriesIndex?.trim(),
                coverUrl,
            });
            setToc(navigation.toc ?? []);

            const rendition = book.renderTo(host, {
                width: '100%',
                height: '100%',
                spread: 'auto',
                minSpreadWidth: 640,
            });
            renditionRef.current = rendition;
            bindRendition(rendition);
            applyEpubTheme(rendition, settingsRef.current, appRef.current);

            const storedPos = localStorage.getItem(`${book.key()}:pos`);
            await rendition.display(storedPos || undefined);
            await ensureLocations(book);
            const pageMap = await buildTocPageMap(book, navigation.toc ?? []);
            setTocPageByHref(pageMap);
            setBookReady(true);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to load EPUB');
        } finally {
            setLoading(false);
        }
    }, [appRef, bindRendition, bookRef, destroyBook, readerRef, renditionRef, setError, settingsRef]);

    const goPrev = useCallback(() => {
        renditionRef.current?.prev();
    }, [renditionRef]);

    const goNext = useCallback(() => {
        renditionRef.current?.next();
    }, [renditionRef]);

    const goToHref = useCallback((href: string) => {
        renditionRef.current?.display(href).catch(() => undefined);
    }, [renditionRef]);

    const goToCfi = useCallback((cfi: string) => {
        renditionRef.current?.display(cfi);
    }, [renditionRef]);

    const goToLocation = useCallback((value: number) => {
        const book = bookRef.current;
        const rendition = renditionRef.current;
        if (!book || !rendition) {
            return;
        }
        const cfi = book.locations.cfiFromLocation(value) as string | -1;
        if (cfi && cfi !== -1) {
            rendition.display(String(cfi));
        }
    }, [bookRef, renditionRef]);

    const commitLocationJump = useCallback(() => {
        const book = bookRef.current;
        const trimmed = locationDraft.trim();
        if (!book || !trimmed) {
            setLocationDraft(String(locationCurrent));
            return;
        }
        const parsed = parseInt(trimmed, 10);
        if (Number.isNaN(parsed)) {
            setLocationDraft(String(locationCurrent));
            return;
        }
        const cfi = book.locations.cfiFromLocation(parsed) as string | -1;
        if (cfi === -1) {
            setLocationDraft(String(locationCurrent));
            return;
        }
        goToLocation(parsed);
    }, [bookRef, goToLocation, locationCurrent, locationDraft]);

    const flashNav = useCallback((button: HTMLButtonElement | null) => {
        if (!button) {
            return;
        }
        button.classList.add('epub-nav-flash');
        window.setTimeout(() => button.classList.remove('epub-nav-flash'), 150);
    }, []);

    useEffect(() => {
        handler.on('open', (payload) => {
            loadDocument(payload);
        }).emit('init');
        return () => destroyBook();
    }, [destroyBook, loadDocument]);

    useEffect(() => {
        const book = bookRef.current;
        if (!bookReady || !book || sidebarTab !== 'toc' || !toc.length) {
            return;
        }
        if (Object.keys(tocPageByHref).length > 0) {
            return;
        }
        let cancelled = false;
        buildTocPageMap(book, toc).then(pageMap => {
            if (!cancelled && Object.keys(pageMap).length > 0) {
                setTocPageByHref(pageMap);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [bookRef, bookReady, sidebarTab, toc, tocPageByHref]);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
                return;
            }
            const prevBtn = document.querySelector('.epub-viewer button.epub-nav.prev') as HTMLButtonElement | null;
            const nextBtn = document.querySelector('.epub-viewer button.epub-nav.next') as HTMLButtonElement | null;
            if (e.key === 'ArrowRight') {
                e.preventDefault();
                goNext();
                flashNav(nextBtn);
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                goPrev();
                flashNav(prevBtn);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [flashNav, goNext, goPrev]);

    useEffect(() => {
        const onResize = () => {
            const host = readerRef.current;
            const rendition = renditionRef.current;
            if (host && rendition) {
                rendition.resize(host.clientWidth, host.clientHeight);
            }
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, [readerRef, renditionRef]);

    return {
        loading,
        meta,
        toc,
        tocPageByHref,
        activeTocHref,
        locationTotal,
        locationDraft,
        setLocationDraft,
        atStart,
        atEnd,
        bookReady,
        goPrev,
        goNext,
        goToHref,
        goToCfi,
        commitLocationJump,
        resetAllSettings,
    };
}
