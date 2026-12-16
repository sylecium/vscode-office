import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { parentPort } from 'worker_threads';
import SevenZip from '7z-wasm';
import { createExtractorFromData, UnrarError } from 'node-unrar-js';
import { resolveContainedPath } from './containedPath';

/** Runs in a worker thread: the 7z and rar engines are synchronous, they would freeze the extension host. */
export type ArchiveTask =
    | { kind: 'sevenZip'; cwd: string; hostRoot: string; args: string[]; encoding?: string }
    | { kind: 'rarList'; source: RarSource; password?: string }
    | { kind: 'rarExtract'; source: RarSource; password?: string; files: string[]; targetPath: string };

/** A path read in the worker, or the bytes of a file that the host could only read through the VS Code file system. */
export type RarSource = string | Uint8Array;

export interface RarEntry {
    path: string;
    fileSize: number;
    compressedSize: number;
    isDirectory: boolean;
}

export interface RarListing {
    entries: RarEntry[];
    encrypted: boolean;
    archiveSize: number;
}

let sevenZipModule: Promise<WebAssembly.Module> | undefined;

// Compiling the wasm takes longer than most listings: it is compiled once per worker, then only instantiated.
function instantiateWasm(imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void) {
    sevenZipModule ??= WebAssembly.compile(readFileSync(join(__dirname, '7zz.wasm')));
    void sevenZipModule.then(async (module) => done(await WebAssembly.instantiate(module, imports), module));
    return {};
}

function decodeOutput(bytes: number[], encoding?: string) {
    const buffer = Buffer.from(bytes);
    if (!encoding || encoding === 'utf8') {
        return buffer.toString('utf8');
    }
    return new TextDecoder(encoding).decode(buffer);
}

async function runSevenZip({ cwd, hostRoot, args, encoding }: Extract<ArchiveTask, { kind: 'sevenZip' }>) {
    const stdoutBytes: number[] = [];
    const stderrBytes: number[] = [];
    const module = await SevenZip({
        stdout: (charCode) => {
            if (charCode !== null) stdoutBytes.push(charCode);
        },
        stderr: (charCode) => {
            if (charCode !== null) stderrBytes.push(charCode);
        },
        instantiateWasm,
    } as Parameters<typeof SevenZip>[0]);

    const mountRoot = '/nodefs';
    module.FS.mkdir(mountRoot);
    module.FS.mount(module.NODEFS, { root: hostRoot }, mountRoot);
    module.FS.chdir(cwd);

    try {
        module.callMain(args);
    } catch (err) {
        const stderr = decodeOutput(stderrBytes, encoding);
        const stdout = decodeOutput(stdoutBytes, encoding);
        throw new Error(stderr.trim() || stdout.trim() || (err as Error).message);
    }
    return decodeOutput(stdoutBytes, encoding);
}

async function openRar(source: RarSource, password?: string) {
    const data = typeof source === 'string' ? readFileSync(source) : source;
    const extractor = await createExtractorFromData({
        data: new Uint8Array(data).buffer as ArrayBuffer,
        password,
    });
    return { extractor, size: data.length };
}

async function listRar({ source, password }: Extract<ArchiveTask, { kind: 'rarList' }>): Promise<RarListing> {
    const { extractor, size } = await openRar(source, password);
    const list = extractor.getFileList();
    const headers = [...list.fileHeaders];
    return {
        entries: headers.map((header) => ({
            path: header.name,
            fileSize: header.unpSize,
            compressedSize: header.packSize,
            isDirectory: header.flags.directory,
        })),
        encrypted: list.arcHeader.flags.headerEncrypted || headers.some((header) => header.flags.encrypted),
        archiveSize: size,
    };
}

async function extractRar({ source, password, files, targetPath }: Extract<ArchiveTask, { kind: 'rarExtract' }>) {
    const { extractor } = await openRar(source, password);
    for (const file of extractor.extract({ files, password }).files) {
        const filePath = resolveContainedPath(targetPath, file.fileHeader.name);
        mkdirSync(resolve(filePath, '..'), { recursive: true });
        writeFileSync(filePath, file.extraction!);
    }
}

async function run(task: ArchiveTask) {
    switch (task.kind) {
        case 'sevenZip': return runSevenZip(task);
        case 'rarList': return listRar(task);
        case 'rarExtract': return extractRar(task);
    }
}

parentPort?.on('message', ({ id, task }: { id: number; task: ArchiveTask }) => {
    run(task).then(
        (result) => parentPort!.postMessage({ id, result }),
        (err) => parentPort!.postMessage({
            id,
            error: { message: err instanceof Error ? err.message : String(err), badPassword: err instanceof UnrarError && err.reason === 'ERAR_BAD_PASSWORD' },
        }),
    );
});
