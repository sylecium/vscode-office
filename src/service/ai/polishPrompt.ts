import { buildAIOutputLanguageInstruction } from './aiOutputLanguage';

export interface PolishPromptOptions {
    prompt?: string;
    goal?: string;
    outputLanguage?: string;
    uiLanguage?: string;
}

export function buildPolishPrompt(markdown: string, options?: PolishPromptOptions): string {
    const parts: string[] = [];
    parts.push('You are a writing assistant.');
    if (options?.prompt) {
        parts.push(options.prompt);
    } else {
        parts.push('Polish the following Markdown text: improve clarity, fix grammar, and enhance readability.');
    }
    if (options?.goal) {
        parts.push(`Focus on: ${options.goal}`);
    }
    parts.push(buildAIOutputLanguageInstruction(options?.outputLanguage, options?.uiLanguage));
    parts.push('Return ONLY the polished Markdown with no extra commentary.\n\n' + markdown);
    return parts.join('\n');
}
