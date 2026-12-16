import {
    InfoCircleOutlined,
    MenuOutlined,
    SearchOutlined,
    SettingOutlined,
    UnorderedListOutlined,
} from '@ant-design/icons';
import { Spin } from 'antd';
import type { Book, NavItem, Rendition } from 'epubjs';
import { ReactNode, useCallback, useRef, useState } from 'react';
import { FONT_OPTIONS, FONT_SIZE_OPTIONS, LINE_SPACING_OPTIONS, THEME_OPTIONS } from './epubConfig';
import { SidebarTab, useEpubReader } from './hooks/useEpubReader';
import { useEpubSearch } from './hooks/useEpubSearch';
import { useEpubSettings } from './hooks/useEpubSettings';
import './Epub.css';

function NavChevron({ direction }: { direction: 'prev' | 'next' }) {
    return (
        <svg className="epub-nav-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <polyline points={direction === 'prev' ? '15 6 9 12 15 18' : '9 6 15 12 9 18'} />
        </svg>
    );
}

function TocItems({
    items,
    indent,
    activeHref,
    pageByHref,
    onSelect,
}: {
    items: NavItem[];
    indent: number;
    activeHref: string | null;
    pageByHref: Record<string, number>;
    onSelect: (href: string) => void;
}) {
    const prefix = '\u00A0'.repeat(indent * 4);
    return (
        <>
            {items.map(item => {
                const hasPage = Object.prototype.hasOwnProperty.call(pageByHref, item.href);
                const page = pageByHref[item.href];
                return (
                <div key={item.href + item.label}>
                    <a
                        className={`item${activeHref === item.href ? ' active' : ''}`}
                        href="#"
                        onClick={e => {
                            e.preventDefault();
                            onSelect(item.href);
                        }}
                    >
                        <span className="label">{prefix}{item.label.trim()}</span>
                        {hasPage ? <span className="page">{page}</span> : null}
                    </a>
                    {item.subitems?.length ? (
                        <TocItems
                            items={item.subitems}
                            indent={indent + 1}
                            activeHref={activeHref}
                            pageByHref={pageByHref}
                            onSelect={onSelect}
                        />
                    ) : null}
                </div>
                );
            })}
        </>
    );
}

export default function Epub() {
    const appRef = useRef<HTMLDivElement>(null);
    const readerRef = useRef<HTMLDivElement>(null);
    const bookRef = useRef<Book | null>(null);
    const renditionRef = useRef<Rendition | null>(null);

    const [error, setError] = useState<string | null>(null);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [sidebarTab, setSidebarTab] = useState<SidebarTab>('toc');

    const openSidebar = useCallback(() => {
        setSidebarTab('toc');
        setSidebarOpen(true);
    }, []);

    const { settings, settingsRef, updateSetting, resetSettings } = useEpubSettings(appRef, renditionRef);
    const {
        searchQuery,
        setSearchQuery,
        searching,
        searchResults,
        searchResultProgress,
        runSearch,
        resetSearch,
    } = useEpubSearch(bookRef, setError);
    const {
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
    } = useEpubReader({
        appRef,
        readerRef,
        bookRef,
        renditionRef,
        settingsRef,
        sidebarTab,
        resetSettings,
        resetSearch,
        onOpenSidebar: openSidebar,
        setError,
    });

    const sidebarTabs: { key: SidebarTab; icon: ReactNode }[] = [
        { key: 'toc', icon: <UnorderedListOutlined /> },
        { key: 'search', icon: <SearchOutlined /> },
        { key: 'info', icon: <InfoCircleOutlined /> },
        { key: 'settings', icon: <SettingOutlined /> },
    ];

    return (
        <div className="epub-viewer" ref={appRef}>
            {error && (
                <div className="error">
                    <div className="error-title">Error</div>
                    <div className="error-info">{error}</div>
                </div>
            )}

            <div
                className={`sidebar-wrapper${sidebarOpen ? '' : ' out'}`}
                onClick={() => setSidebarOpen(false)}
            >
                <div className="sidebar" onClick={e => e.stopPropagation()}>
                    <div className="tab-list">
                        {sidebarTabs.map(tab => (
                            <a
                                key={tab.key}
                                className={`item${sidebarTab === tab.key ? ' active' : ''}`}
                                onClick={() => setSidebarTab(tab.key)}
                            >
                                <span className="icon">{tab.icon}</span>
                            </a>
                        ))}
                    </div>
                    <div className="tab-container">
                        {sidebarTab === 'toc' && (
                            <div className="tab toc">
                                <div className="toc-list">
                                    {toc.length ? (
                                        <TocItems
                                            items={toc}
                                            indent={0}
                                            activeHref={activeTocHref}
                                            pageByHref={tocPageByHref}
                                            onSelect={goToHref}
                                        />
                                    ) : null}
                                </div>
                            </div>
                        )}

                        {sidebarTab === 'search' && (
                            <div className="tab search">
                                <div className="search-bar">
                                    <input
                                        type="text"
                                        className="search-box"
                                        placeholder="Search book..."
                                        value={searchQuery}
                                        onChange={e => setSearchQuery(e.target.value)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') {
                                                runSearch();
                                            }
                                        }}
                                    />
                                    <button type="button" className="search-button" onClick={runSearch} disabled={searching}>
                                        <span className="icon"><SearchOutlined /></span>
                                    </button>
                                </div>
                                <div className="search-results">
                                    {searchResults.map(result => {
                                        const width = searchResultProgress[result.cfi] ?? '0%';
                                        return (
                                            <a
                                                key={result.cfi}
                                                className="item"
                                                href="#"
                                                onClick={e => {
                                                    e.preventDefault();
                                                    goToCfi(result.cfi);
                                                }}
                                            >
                                                <div className="text">{result.excerpt.trim()}</div>
                                                <div className="pbar">
                                                    <div className="pbar-inner" style={{ width }} />
                                                </div>
                                            </a>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {sidebarTab === 'info' && (
                            <div className="tab info">
                                {meta?.coverUrl ? (
                                    <div className="cover-wrapper">
                                        <img className="cover" src={meta.coverUrl} alt="cover" />
                                    </div>
                                ) : null}
                                {meta ? (
                                    <>
                                        <div className="title">{meta.title}</div>
                                        {meta.series ? (
                                            <div className="series-info">
                                                <span className="series-name">{meta.series}</span>
                                                {meta.seriesIndex ? (
                                                    <>
                                                        <span className="divider"> - </span>
                                                        <span className="series-index">{meta.seriesIndex}</span>
                                                    </>
                                                ) : null}
                                            </div>
                                        ) : null}
                                        {meta.author ? <div className="author">{meta.author}</div> : null}
                                        {meta.description ? (
                                            <div className="description">{meta.description.replace(/<[^>]*>/g, '')}</div>
                                        ) : null}
                                    </>
                                ) : null}
                            </div>
                        )}

                        {sidebarTab === 'settings' && (
                            <div className="tab settings">
                                <div className="setting">
                                    <div className="setting-label">Themes</div>
                                    <div className="setting-content theme chips" data-chips="theme">
                                        {THEME_OPTIONS.map(option => (
                                            <div
                                                key={option.value}
                                                className={`theme chip${settings.theme === option.value ? ' active' : ''}`}
                                                style={{ background: option.bg, color: option.fg }}
                                                onClick={() => updateSetting('theme', option.value)}
                                            >
                                                {option.label}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="setting">
                                    <div className="setting-label">Font</div>
                                    <div className="setting-content font chips" data-chips="font">
                                        {FONT_OPTIONS.map(option => (
                                            <div
                                                key={option.value}
                                                className={`font chip${settings.font === option.value ? ' active' : ''}`}
                                                style={{ fontFamily: option.value }}
                                                onClick={() => updateSetting('font', option.value)}
                                            >
                                                {option.label}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="setting">
                                    <div className="setting-label">Font Size</div>
                                    <div className="setting-content font-size chips" data-chips="font-size">
                                        {FONT_SIZE_OPTIONS.map(size => (
                                            <div
                                                key={size}
                                                className={`size chip${settings.fontSize === size ? ' active' : ''}`}
                                                style={{ fontSize: size }}
                                                onClick={() => updateSetting('fontSize', size)}
                                            >
                                                {size.replace('pt', '')}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="setting">
                                    <div className="setting-label">Line Spacing</div>
                                    <div className="setting-content line-spacing chips" data-chips="line-spacing">
                                        {LINE_SPACING_OPTIONS.map(value => (
                                            <div
                                                key={value}
                                                className={`size chip${settings.lineSpacing === value ? ' active' : ''}`}
                                                onClick={() => updateSetting('lineSpacing', value)}
                                            >
                                                {value}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="setting">
                                    <div className="setting-label">Reset</div>
                                    <div className="setting-content">
                                        <a
                                            href="#"
                                            onClick={e => {
                                                e.preventDefault();
                                                resetAllSettings();
                                            }}
                                        >
                                            Reset All
                                        </a>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="epub-bar">
                <div className="left">
                    <button
                        type="button"
                        className={`sidebar-button${bookReady ? '' : ' hidden'}`}
                        onClick={openSidebar}
                    >
                        <span className="icon"><MenuOutlined /></span>
                    </button>
                </div>
                <div className="title">
                    {meta ? (
                        <>
                            <span className="book-title">{meta.title}</span>
                            {meta.author ? (
                                <>
                                    <span className="divider"> - </span>
                                    <span className="book-author">{meta.author}</span>
                                </>
                            ) : null}
                        </>
                    ) : null}
                </div>
                <div className="right" />
            </div>

            <div className="epub-reader">
                {loading && (
                    <div className="epub-loading">
                        <Spin />
                    </div>
                )}
                <button
                    type="button"
                    className={`epub-nav prev${bookReady ? '' : ' hidden'}`}
                    disabled={atStart}
                    onClick={goPrev}
                    aria-label="Previous page"
                >
                    <NavChevron direction="prev" />
                </button>
                <div className="epub-reader-host" ref={readerRef} />
                <button
                    type="button"
                    className={`epub-nav next${bookReady ? '' : ' hidden'}`}
                    disabled={atEnd}
                    onClick={goNext}
                    aria-label="Next page"
                >
                    <NavChevron direction="next" />
                </button>
            </div>

            <div className="epub-bar epub-bar-bottom">
                <div className="loc">
                    {bookReady && locationTotal > 0 ? (
                        <span className="loc-jump">
                            <input
                                type="text"
                                inputMode="numeric"
                                className="loc-input"
                                aria-label="Current location"
                                value={locationDraft}
                                onChange={e => setLocationDraft(e.target.value)}
                                onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                        e.currentTarget.blur();
                                    }
                                }}
                                onBlur={commitLocationJump}
                            />
                            <span className="loc-total">/{locationTotal}</span>
                        </span>
                    ) : null}
                </div>
            </div>
        </div>
    );
}
