function unavailable(method: string): never {
    throw new Error(`Node.js "fs.${method}" is not available in the web extension host.`);
}

function stubFn(method: string) {
    return () => unavailable(method);
}

export const readFileSync = stubFn('readFileSync');
export const writeFileSync = stubFn('writeFileSync');
export const existsSync = stubFn('existsSync');
export const mkdirSync = stubFn('mkdirSync');
export const copyFileSync = stubFn('copyFileSync');
export const readdirSync = stubFn('readdirSync');
export const renameSync = stubFn('renameSync');
export const lstatSync = stubFn('lstatSync');
export const rm = stubFn('rm');
export const createReadStream = stubFn('createReadStream');
const promiseStub = (method: string) => async () => unavailable(`promises.${method}`);
export const promises = {
    access: promiseStub('access'),
    writeFile: promiseStub('writeFile'),
    stat: promiseStub('stat'),
    chmod: promiseStub('chmod'),
    rename: promiseStub('rename'),
    rm: promiseStub('rm'),
};

export default {
    readFileSync,
    writeFileSync,
    existsSync,
    mkdirSync,
    copyFileSync,
    readdirSync,
    lstatSync,
    renameSync,
    rm,
    createReadStream,
    promises,
};
