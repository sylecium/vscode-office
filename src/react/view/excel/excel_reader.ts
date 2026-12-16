import ExcelJS from 'devextreme-exceljs-fork';
import type * as ExcelTypes from 'devextreme-exceljs-fork';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { parseCsv } from './csvParser';
import { decodeCsvBuffer } from './csvEncoding';
import { DEFAULT_ROW_HEIGHT_PX, excelFreezeToExpr, excelRowHeightToPx, readAutofilterRef } from './excel_meta';
import { readWorksheetSortStateXml } from './excel_sort_state';
import { excelJsCellToStyle, StyleRegistry } from './excel_styles';
import { mergeHyperlinkMaps, readCellHyperlink } from './excel_hyperlink';
import { readWorksheetBackgroundImage, readWorksheetImages } from './excel_images';
import { readWorksheetValidations } from './excel_validation';
import {
    isWorksheetProtected,
    readCellEditableFromExcel,
    readWorksheetProtection,
} from './excel_protection';
import type { CellData, SheetData } from './x-spreadsheet/index';
import { dateToText, isNumberText, serialToDate, type CellSource } from './excel_source';

type RowMap = NonNullable<SheetData['rows']>;

type ExcelJsWorksheetWithMerges = ExcelTypes.Worksheet & {
    _merges?: Record<string, string | { range?: string }>;
    model: ExcelTypes.Worksheet['model'] & {
        mergeCells?: string[];
        merges?: string[];
    };
};

export interface ExcelData {
    sheets: SheetData[];
    maxCols: number;
    maxLength?: number;
    /** Detected column delimiter when loading CSV/TSV */
    csvDelimiter?: string;
    /** Record separator of the CSV/TSV source, so a save does not turn CRLF into LF. */
    csvLineEnding?: string;
    /** The source ended with a record separator. */
    csvTrailingNewline?: boolean;
}

const MIN_COL_WIDTH = 70;
const MAX_COL_WIDTH = 300;
const DEFAULT_COL_WIDTH = 100;
const CHAR_WIDTH = 8;
const MAX_ROWS_TO_CHECK = 10;

const clampColWidth = (width: number) => Math.min(Math.max(width, MIN_COL_WIDTH), MAX_COL_WIDTH);

const calculateColWidth = (rows: any[], colIndex: number): number => {
    let maxLength = 0;
    for (let i = 0; i < Math.min(rows.length, MAX_ROWS_TO_CHECK); i += 1) {
        const cell = rows[i][colIndex];
        if (cell) {
            const length = String(cell).length;
            if (length > maxLength) {
                maxLength = length;
            }
        }
    }
    return clampColWidth(maxLength * CHAR_WIDTH);
};

const excelColWidthToPx = (width?: number) => {
    if (width == null) return null;
    return Math.round(width * 7 + 5);
};

const normalizeMergeRange = (merge: unknown): string | null => {
    if (typeof merge === 'string') return merge;
    if (merge && typeof merge === 'object' && 'range' in merge) {
        const range = (merge as { range?: unknown }).range;
        return typeof range === 'string' ? range : null;
    }
    return null;
};

const readWorksheetMerges = (worksheet: ExcelTypes.Worksheet): string[] => {
    const ws = worksheet as ExcelJsWorksheetWithMerges;
    const mergeCandidates = [
        ...(ws.model?.merges ?? []),
        ...(ws.model?.mergeCells ?? []),
        ...Object.values(ws._merges ?? {}),
    ];
    const merges = mergeCandidates
        .map(normalizeMergeRange)
        .filter((it): it is string => Boolean(it));
    return Array.from(new Set(merges));
};

const expandSizeForMerge = (merge: string, size: { maxRow: number; maxCols: number }) => {
    const range = XLSX.utils.decode_range(merge);
    size.maxRow = Math.max(size.maxRow, range.e.r + 1);
    size.maxCols = Math.max(size.maxCols, range.e.c + 1);
};

const readSheetJsMerges = (worksheet: XLSX.WorkSheet) => (worksheet['!merges'] ?? [])
    .map(merge => XLSX.utils.encode_range(merge));

const expandSizeForSheetJsMerge = (merge: XLSX.Range, size: { maxRow: number; maxCols: number }) => {
    size.maxRow = Math.max(size.maxRow, merge.e.r + 1);
    size.maxCols = Math.max(size.maxCols, merge.e.c + 1);
};

const buildCsvCols = (rows: any[][], colCount: number) => {
    const cols: Record<number, { width: number }> = {};
    for (let i = 0; i < colCount; i += 1) {
        cols[i] = { width: calculateColWidth(rows, i) };
    }
    return cols;
};

const buildColsFromWorksheet = (worksheet: ExcelTypes.Worksheet, colCount: number) => {
    const cols: Record<number, { width: number }> = {};
    for (let i = 1; i <= colCount; i += 1) {
        const width = excelColWidthToPx(worksheet.getColumn(i).width) ?? DEFAULT_COL_WIDTH;
        cols[i - 1] = { width: clampColWidth(width) };
    }
    return cols;
};

const formatCellText = (cell: ExcelTypes.Cell) => {
    const raw = cell.value;
    if (raw && typeof raw === 'object' && 'hyperlink' in raw) {
        const hv = raw as ExcelTypes.CellHyperlinkValue;
        return hv.text || hv.hyperlink || '';
    }
    if (cell.formula) return `=${cell.formula}`;
    const value = cell.value;
    if (value && typeof value === 'object' && 'formula' in value) {
        const formula = (value as { formula?: string }).formula;
        if (formula) return `=${formula}`;
    }
    if (cell.value == null) return '';
    // ExcelJS `text` is Date.toString() for dates, so they come first.
    if (cell.value instanceof Date) return dateToText(cell.value);
    if (typeof cell.value === 'object' && 'error' in cell.value) return String(cell.value.error);
    if (cell.text) return cell.text;
    return String(cell.value);
};

/** Values that retyping the grid text would turn into another type. */
const readCellSource = (cell: ExcelTypes.Cell, text: string): CellSource | undefined => {
    if (cell.formula) {
        const raw = cell.value;
        const result = raw && typeof raw === 'object' && 'result' in raw ? raw.result : undefined;
        // Dates and errors are not JSON-safe: the grid clones cells through JSON.
        if (typeof result === 'number' || typeof result === 'string' || typeof result === 'boolean') {
            return { text, value: result, formula: cell.formula };
        }
        return undefined;
    }
    const value = cell.value;
    if (value == null) return undefined;
    if (value instanceof Date) return text ? { text, value: value.getTime(), date: true } : undefined;
    if (typeof value === 'boolean') return { text, value };
    if (typeof value === 'string') {
        return isNumberText(value) || value.startsWith('=') ? { text, value } : undefined;
    }
    return typeof value === 'object' && ('richText' in value || 'error' in value) ? { text, value } : undefined;
};

const readFreezeFromWorksheet = (worksheet: ExcelTypes.Worksheet): string | undefined => {
    const views = worksheet.views;
    if (!views?.length) return undefined;
    for (let i = 0; i < views.length; i += 1) {
        const view = views[i];
        if (view.state === 'frozen') {
            const xSplit = view.xSplit ?? 0;
            const ySplit = view.ySplit ?? 0;
            return excelFreezeToExpr(xSplit, ySplit);
        }
    }
    return undefined;
};

type ExcelJsSheetExtras = Pick<SheetData, 'freeze' | 'autofilter'>;

const readSheetExtras = (worksheet: ExcelTypes.Worksheet): ExcelJsSheetExtras => {
    const extras: ExcelJsSheetExtras = {};
    const freeze = readFreezeFromWorksheet(worksheet);
    if (freeze) extras.freeze = freeze;
    const autofilter = readAutofilterRef(worksheet.autoFilter);
    if (autofilter) extras.autofilter = autofilter;
    return extras;
};

const applyRowHeight = (rows: RowMap, ri: number, excelRow: ExcelTypes.Row) => {
    if (excelRow.height == null) return;
    const px = excelRowHeightToPx(excelRow.height);
    if (Math.abs(px - DEFAULT_ROW_HEIGHT_PX) < 1) return;
    const existing = rows[ri];
    if (existing && typeof existing === 'object' && 'cells' in existing) {
        existing.height = px;
    } else {
        rows[ri] = { cells: {}, height: px };
    }
};

/** ExcelJS drops the sort of an autofilter, so it is read from the sheet XML, and only for the sheets that have an autofilter. */
const readWorkbookSortStateXml = async (buffer: ArrayBuffer, filteredSheets: Set<number>) => {
    const entries = new Map<number, ReturnType<typeof readWorksheetSortStateXml>>();
    if (filteredSheets.size === 0) return entries;
    const zip = await JSZip.loadAsync(buffer);
    const worksheetFiles = Object.keys(zip.files)
        .map((name) => {
            const match = /^xl\/worksheets\/sheet(\d+)\.xml$/i.exec(name);
            return match ? { index: Number(match[1]) - 1, name } : null;
        })
        .filter((it): it is { index: number; name: string } => Boolean(it))
        .filter((it) => filteredSheets.has(it.index))
        .sort((a, b) => a.index - b.index);

    for (let i = 0; i < worksheetFiles.length; i += 1) {
        const file = worksheetFiles[i];
        const xml = await zip.file(file.name)?.async('string');
        if (!xml) continue;
        entries.set(file.index, readWorksheetSortStateXml(xml));
    }

    return entries;
};

const convertExcelJsWorksheet = (worksheet: ExcelTypes.Worksheet, workbook: ExcelTypes.Workbook): Pick<SheetData, 'rows' | 'cols' | 'styles' | 'merges' | 'freeze' | 'autofilter' | 'hyperlinks' | 'validations' | 'sheetProtection' | 'images' | 'backgroundImage'> => {
    const rows: RowMap = {};
    const styleRegistry = new StyleRegistry();
    const hyperlinkParts: Record<string, { link: string; tooltip?: string }>[] = [];
    const sheetProtected = isWorksheetProtected(worksheet);
    const sheetProtection = readWorksheetProtection(worksheet);
    let maxCols = 0;
    let maxRow = 0;

    worksheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
        if (!row || row.cellCount === 0) return;
        const ri = rowNumber - 1;
        const cells: Record<number, CellData> = {};
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
            if (cell.isMerged && cell.address !== cell.master.address) {
                // A covered cell has no value of its own, but keeps its style, such as a border.
                const coveredStyle = styleRegistry.add(excelJsCellToStyle(cell));
                if (coveredStyle != null) cells[colNumber - 1] = { text: '', style: coveredStyle };
                return;
            }

            const ci = colNumber - 1;
            const text = formatCellText(cell);
            const cellStyle = excelJsCellToStyle(cell);
            const editable = readCellEditableFromExcel(cell, sheetProtected);
            const hl = readCellHyperlink(cell, ri, ci);
            const note = cell.note;
            if (!text && !cellStyle && editable === undefined && !Object.keys(hl).length && !note) return;

            const styleIndex = styleRegistry.add(cellStyle);
            const cellData: CellData = { text };
            const source = readCellSource(cell, text);
            if (source) cellData.source = source;
            if (cell.numFmt) {
                cellData.numFmt = cell.numFmt;
                cellData.numFmtFormat = cellStyle?.format;
            }
            if (styleIndex != null) cellData.style = styleIndex;
            if (editable !== undefined) cellData.editable = editable;
            if (note) cellData.note = note;
            cells[ci] = cellData;
            if (ci + 1 > maxCols) maxCols = ci + 1;
            if (ri + 1 > maxRow) maxRow = ri + 1;
            if (Object.keys(hl).length) hyperlinkParts.push(hl);
        });
        if (Object.keys(cells).length > 0) {
            rows[ri] = { cells };
        }
        applyRowHeight(rows, ri, row);
    });

    const rowCount = Math.max(maxRow, worksheet.rowCount || 0);
    for (let rowNumber = 1; rowNumber <= rowCount; rowNumber += 1) {
        if (rows[rowNumber - 1]) continue;
        const excelRow = worksheet.getRow(rowNumber);
        if (excelRow.height == null) continue;
        applyRowHeight(rows, rowNumber - 1, excelRow);
        if (rowNumber > maxRow) maxRow = rowNumber;
    }

    const merges = readWorksheetMerges(worksheet);
    const sheetSize = { maxRow, maxCols };
    merges.forEach(merge => expandSizeForMerge(merge, sheetSize));
    maxRow = sheetSize.maxRow;
    maxCols = sheetSize.maxCols;

    const colCount = Math.max(maxCols, worksheet.columnCount || 0);
    const cols = buildColsFromWorksheet(worksheet, colCount);
    const styles = styleRegistry.getStyles();
    const sheetExtras = readSheetExtras(worksheet);
    const hyperlinks = mergeHyperlinkMaps(...hyperlinkParts);
    const validations = readWorksheetValidations(worksheet);
    const images = readWorksheetImages(worksheet, workbook);
    const backgroundImage = readWorksheetBackgroundImage(worksheet, workbook);

    return {
        rows: { len: maxRow, ...rows },
        cols: { len: colCount, ...cols },
        styles: styles.length > 0 ? styles : undefined,
        merges: merges.length > 0 ? merges : undefined,
        ...(Object.keys(hyperlinks).length ? { hyperlinks } : {}),
        ...(validations.length ? { validations } : {}),
        ...(sheetProtection ? { sheetProtection } : {}),
        ...(images.length ? { images } : {}),
        ...(backgroundImage ? { backgroundImage } : {}),
        ...sheetExtras,
    };
};

const convertExcelJsWorkbook = (
    workbook: ExcelTypes.Workbook,
    sortStateXmlMap?: Map<number, ReturnType<typeof readWorksheetSortStateXml>>,
): ExcelData => {
    const sheets: SheetData[] = [];
    let maxLength = 0;
    let maxCols = 26;

    workbook.worksheets.forEach((worksheet, index) => {
        const converted = convertExcelJsWorksheet(worksheet, workbook);
        const xmlAutofilter = sortStateXmlMap?.get(index);
        if (xmlAutofilter?.sort && converted.autofilter?.ref) {
            converted.autofilter.sort = xmlAutofilter.sort;
        }
        const rowCount = converted.rows?.len ?? 0;
        if (maxLength < rowCount) maxLength = rowCount;

        const colLen = converted.cols?.len ?? 0;
        if (colLen > maxCols) maxCols = colLen;

        sheets.push({
            name: worksheet.name,
            rows: converted.rows,
            cols: converted.cols,
            ...(converted.styles ? { styles: converted.styles } : {}),
            ...(converted.merges ? { merges: converted.merges } : {}),
            ...(converted.freeze ? { freeze: converted.freeze } : {}),
            ...(converted.autofilter ? { autofilter: converted.autofilter } : {}),
            ...(converted.hyperlinks ? { hyperlinks: converted.hyperlinks } : {}),
            ...(converted.validations ? { validations: converted.validations } : {}),
            ...(converted.sheetProtection ? { sheetProtection: converted.sheetProtection } : {}),
            ...(converted.images ? { images: converted.images } : {}),
            ...(converted.backgroundImage ? { backgroundImage: converted.backgroundImage } : {}),
        });
    });

    return { sheets, maxLength, maxCols };
};

const EXCELJS_COMMENTS_TARGET = /^\.\.\/comments\d+\.xml$/;
const EXCELJS_VML_TARGET = /^\.\.\/drawings\/vmlDrawing\d+\.vml$/;
const PLAIN_NOTE_TEXT = /<text>(\s*<t[\s>][\s\S]*?<\/t>\s*)<\/text>/g;

const resolveSheetRelTarget = (target: string) => {
    if (target.startsWith('/')) return target.slice(1);
    const parts: string[] = [];
    for (const part of `xl/worksheets/${target}`.split('/')) {
        if (part === '..') parts.pop();
        else if (part !== '.') parts.push(part);
    }
    return parts.join('/');
};

/** Appends a cell format that changes nothing (default font, fill, border and number format) and returns its index. */
const addNoteStyle = async (zip: JSZip): Promise<number | undefined> => {
    const xml = await zip.file('xl/styles.xml')?.async('string');
    const count = xml ? /<cellXfs count="(\d+)"/.exec(xml) : null;
    if (!xml || !count || !xml.includes('</cellXfs>')) return undefined;
    const index = Number(count[1]);
    zip.file('xl/styles.xml', xml
        .replace(count[0], `<cellXfs count="${index + 1}"`)
        .replace('</cellXfs>', '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>'));
    return index;
};

/**
 * ExcelJS reads notes only from `xl/commentsN.xml` and `xl/drawings/vmlDrawingN.vml`, referenced as
 * `../commentsN.xml`. openpyxl writes other names with absolute targets, so those parts are renamed.
 * Files that already match are returned as they are.
 */
const normalizeNoteParts = async (buffer: ArrayBuffer): Promise<ArrayBuffer> => {
    const zip = await JSZip.loadAsync(buffer);
    const used = new Set(Object.keys(zip.files));
    const claim = (part: (n: number) => string) => {
        let n = 1;
        while (used.has(part(n))) n += 1;
        used.add(part(n));
        return part(n);
    };
    const moved = new Map<string, string>();
    const renames: [string, string][] = [];
    const relsFiles = zip.file(/^xl\/worksheets\/_rels\/sheet\d+\.xml\.rels$/);

    for (const relsFile of relsFiles) {
        const xml = await relsFile.async('string');
        const newXml = xml.replace(/<Relationship\b[^>]*\/>/g, (rel) => {
            const type = /\bType="([^"]*)"/.exec(rel)?.[1] ?? '';
            const isComments = /\/comments$/.test(type);
            const isVml = /\/vmlDrawing$/.test(type);
            const target = /\bTarget=(["'])([^"']*)\1/.exec(rel)?.[2];
            if (!target || !(isComments || isVml)) return rel;
            if (isComments ? EXCELJS_COMMENTS_TARGET.test(target) : EXCELJS_VML_TARGET.test(target)) return rel;

            const oldPath = resolveSheetRelTarget(target);
            if (!zip.file(oldPath)) return rel;
            let newPath = moved.get(oldPath);
            if (!newPath) {
                newPath = claim(isComments
                    ? (n) => `xl/comments${n}.xml`
                    : (n) => `xl/drawings/vmlDrawing${n}.vml`);
                moved.set(oldPath, newPath);
                renames.push([oldPath, newPath]);
            }
            return rel.replace(/\bTarget=(["'])[^"']*\1/, `Target="../${newPath.slice('xl/'.length)}"`);
        });
        if (newXml !== xml) zip.file(relsFile.name, newXml);
    }

    for (const [oldPath, newPath] of renames) {
        const content = await zip.file(oldPath)?.async('uint8array');
        if (content) zip.file(newPath, content);
        zip.remove(oldPath);
    }

    // ExcelJS reads only runs (<r>) in a note, while openpyxl writes its text directly under <text>.
    let changed = renames.length > 0;
    for (const file of zip.file(/^xl\/comments\d+\.xml$/)) {
        const xml = await file.async('string');
        const fixed = xml.replace(PLAIN_NOTE_TEXT, '<text><r>$1</r></text>');
        if (fixed === xml) continue;
        zip.file(file.name, fixed);
        changed = true;
    }

    // ExcelJS reads a note only on a cell that has a value or a style, so an empty note cell gets one.
    let noteStyle: number | undefined;
    for (const relsFile of zip.file(/^xl\/worksheets\/_rels\/sheet\d+\.xml\.rels$/)) {
        const commentsTarget = /Target="\.\.\/(comments\d+\.xml)"/.exec(await relsFile.async('string'));
        const sheetPath = relsFile.name.replace('_rels/', '').replace(/\.rels$/, '');
        const commentsXml = commentsTarget && await zip.file(`xl/${commentsTarget[1]}`)?.async('string');
        const sheet = zip.file(sheetPath);
        if (!commentsXml || !sheet) continue;
        let sheetXml = await sheet.async('string');
        let patched = false;
        for (const [, ref] of commentsXml.matchAll(/<comment\b[^>]*?\bref="([A-Z]+\d+)"/g)) {
            const cell = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|></c>)`).exec(sheetXml);
            if (!cell || / s=/.test(cell[1])) continue;
            noteStyle ??= await addNoteStyle(zip);
            if (noteStyle === undefined) break;
            sheetXml = sheetXml.replace(cell[0], `<c r="${ref}" s="${noteStyle}"/>`);
            patched = true;
        }
        if (patched) {
            zip.file(sheetPath, sheetXml);
            changed = true;
        }
    }
    return changed ? zip.generateAsync({ type: 'arraybuffer' }) : buffer;
};

const loadWithExcelJs = async (buffer: ArrayBuffer): Promise<ExcelData> => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await normalizeNoteParts(buffer));
    const filteredSheets = new Set<number>();
    workbook.worksheets.forEach((worksheet, index) => {
        if (worksheet.autoFilter) filteredSheets.add(index);
    });
    const sortStateXmlMap = await readWorkbookSortStateXml(buffer, filteredSheets);
    return convertExcelJsWorkbook(workbook, sortStateXmlMap);
};

const sheetJsColWidthToPx = (col?: XLSX.ColInfo) => {
    if (!col) return null;
    if (col.wpx != null) return col.wpx;
    if (col.wch != null) return col.wch * CHAR_WIDTH;
    if (col.width != null) return col.width * CHAR_WIDTH;
    return null;
};

const buildColsFromSheetJsWorksheet = (worksheet: XLSX.WorkSheet, colCount: number) => {
    const cols: Record<number, { width: number }> = {};
    const sheetCols = worksheet['!cols'];
    for (let i = 0; i < colCount; i += 1) {
        const width = sheetJsColWidthToPx(sheetCols?.[i]) ?? DEFAULT_COL_WIDTH;
        cols[i] = { width: clampColWidth(width) };
    }
    return cols;
};

/** Keeps the stored value as grid text; the number format only drives the display. */
const convertSheetJsCell = (cell: XLSX.CellObject, date1904: boolean): CellData | undefined => {
    const numFmt = typeof cell.z === 'string' && cell.z !== 'General' ? cell.z : undefined;
    const format = numFmt ? { numFmt, numFmtFormat: 'normal' } : {};
    if (cell.f) {
        const text = `=${cell.f}`;
        return { text, ...format, source: { text, value: cell.v, type: cell.t as CellSource['type'], formula: cell.f } };
    }
    if (cell.v == null) return undefined;
    if (cell.t === 'n') {
        const serial = cell.v as number;
        if (numFmt && XLSX.SSF.is_date(numFmt)) {
            // Times without a day keep their formatted text.
            const text = serial < 1 && cell.w ? cell.w : dateToText(serialToDate(serial + (date1904 ? 1462 : 0)));
            return { text, ...format, source: { text, value: serial + (date1904 ? 1462 : 0), type: 'n', date: true } };
        }
        return { text: String(serial), ...format };
    }
    if (cell.t === 'b') {
        const text = cell.v ? 'TRUE' : 'FALSE';
        return { text, source: { text, value: cell.v, type: 'b' } };
    }
    if (cell.t === 'e') {
        const text = cell.w ?? '#VALUE!';
        return { text, source: { text, value: cell.v, type: 'e' } };
    }
    const text = String(cell.v);
    if (!text) return undefined;
    return isNumberText(text) || text.startsWith('=') ? { text, source: { text, value: text, type: 's' } } : { text };
};

const convertSheetJsWorksheet = (worksheet: XLSX.WorkSheet, date1904: boolean): Pick<SheetData, 'rows' | 'cols' | 'merges'> => {
    const rows: RowMap = {};
    let maxCols = 0;
    let maxRow = 0;
    const ref = worksheet['!ref'];
    if (!ref) {
        return { rows: { len: 0 }, cols: { len: 0 } };
    }

    const range = XLSX.utils.decode_range(ref);
    for (let ri = range.s.r; ri <= range.e.r; ri += 1) {
        const cells: Record<number, CellData> = {};
        let hasContent = false;
        for (let ci = range.s.c; ci <= range.e.c; ci += 1) {
            const addr = XLSX.utils.encode_cell({ r: ri, c: ci });
            const cell = worksheet[addr];
            if (!cell) continue;
            const cellData = convertSheetJsCell(cell, date1904);
            if (!cellData) continue;
            cells[ci] = cellData;
            hasContent = true;
            if (ci + 1 > maxCols) maxCols = ci + 1;
            if (ri + 1 > maxRow) maxRow = ri + 1;
        }
        if (hasContent) {
            rows[ri] = { cells };
        }
    }

    const sheetSize = { maxRow, maxCols };
    (worksheet['!merges'] ?? []).forEach(merge => expandSizeForSheetJsMerge(merge, sheetSize));
    maxRow = sheetSize.maxRow;
    maxCols = sheetSize.maxCols;

    const colCount = Math.max(maxCols, range.e.c - range.s.c + 1);
    const merges = readSheetJsMerges(worksheet);
    return {
        rows: { len: maxRow, ...rows },
        cols: { len: colCount, ...buildColsFromSheetJsWorksheet(worksheet, colCount) },
        merges: merges.length > 0 ? merges : undefined,
    };
};

const convertSheetJsWorkbook = (workbook: XLSX.WorkBook): ExcelData => {
    const sheets: SheetData[] = [];
    let maxLength = 0;
    let maxCols = 26;

    for (const sheetName of workbook.SheetNames) {
        const converted = convertSheetJsWorksheet(workbook.Sheets[sheetName], Boolean(workbook.Workbook?.WBProps?.date1904));
        const rowCount = converted.rows?.len ?? 0;
        if (maxLength < rowCount) maxLength = rowCount;

        const colLen = converted.cols?.len ?? 0;
        if (colLen > maxCols) maxCols = colLen;

        sheets.push({
            name: sheetName,
            rows: converted.rows,
            cols: converted.cols,
            ...(converted.merges ? { merges: converted.merges } : {}),
        });
    }

    return { sheets, maxLength, maxCols };
};

const loadWithSheetJs = (buffer: ArrayBuffer): ExcelData => {
    // Dates stay serial numbers: the SheetJS Date conversion depends on the local time zone.
    const workbook = XLSX.read(buffer, { type: 'array', cellNF: true });
    return convertSheetJsWorkbook(workbook);
};

const loadCsv = (buffer: ArrayBuffer, delimiter?: string): ExcelData => {
    let maxCols = 26;
    const emptySheet = { maxCols, sheets: [{ name: 'Sheet1', rows: { len: 0 } }] };
    const csvStr = decodeCsvBuffer(buffer);
    if (!csvStr) return emptySheet;

    const { rows, delimiter: csvDelimiter } = parseCsv(csvStr, delimiter);
    const csvLineEnding = csvStr.includes('\r\n') ? '\r\n' : csvStr.includes('\r') ? '\r' : '\n';
    const csvTrailingNewline = /[\r\n]$/.test(csvStr);
    const colCount = rows.reduce((max, row) => Math.max(max, row.length), 0);

    const processedRows: RowMap = {};
    for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const cells: Record<number, CellData> = {};
        for (let j = 0; j < row.length; j += 1) {
            cells[j] = { text: row[j] == null ? '' : String(row[j]) };
            if (j + 1 > maxCols) maxCols = j + 1;
        }
        processedRows[i] = { cells };
    }

    return {
        maxCols,
        maxLength: rows.length,
        csvDelimiter,
        csvLineEnding,
        csvTrailingNewline,
        sheets: [{
            name: 'Sheet1',
            rows: { len: rows.length, ...processedRows },
            cols: { len: colCount, ...buildCsvCols(rows, colCount) },
        }],
    };
};

const isCsvExt = (ext: string) => /csv|tsv/.test(ext.toLowerCase());
const isOdsExt = (ext: string) => ext.toLowerCase().includes('ods');
const isXlsExt = (ext: string) => ext.toLowerCase().replace(/^\./, '') === 'xls';

export async function loadSheets(buffer: ArrayBuffer, ext: string): Promise<ExcelData> {
    if (isCsvExt(ext)) {
        return loadCsv(buffer, ext.toLowerCase().replace(/^\./, '') === 'tsv' ? '\t' : undefined);
    }
    if (isXlsExt(ext) || isOdsExt(ext)) {
        return loadWithSheetJs(buffer);
    }
    return loadWithExcelJs(buffer);
}

export function readCSV(buffer: ArrayBuffer): ExcelData {
    return loadCsv(buffer);
}

export async function readExcel(buffer: ArrayBuffer): Promise<ExcelData> {
    return loadWithExcelJs(buffer);
}
