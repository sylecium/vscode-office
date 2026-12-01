const SKIP_WINDOWS_USER = /^(Public|Default|Default User|All Users|desktop\.ini)$/i;

/** Windows browsers as seen from a WSL filesystem. */
export function wslChromiumCandidates(userNames: string[]): string[] {
    const paths = [
        "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe",
        "/mnt/c/Program Files (x86)/Google/Chrome/Application/chrome.exe",
        "/mnt/c/Program Files/Microsoft/Edge/Application/msedge.exe",
        "/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    ];
    for (const name of userNames) {
        if (!name || SKIP_WINDOWS_USER.test(name)) continue;
        paths.push(`/mnt/c/Users/${name}/AppData/Local/Google/Chrome/Application/chrome.exe`);
        paths.push(`/mnt/c/Users/${name}/AppData/Local/Microsoft/Edge/Application/msedge.exe`);
    }
    return paths;
}

export function isWslEnvironment(platform: string, env: NodeJS.ProcessEnv, hasInterop: boolean): boolean {
    return platform === "linux" && (!!env.WSL_DISTRO_NAME || hasInterop);
}
