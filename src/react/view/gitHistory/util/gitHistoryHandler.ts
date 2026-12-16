import type { GitHistoryExtensionEvents, GitHistoryWebviewEvents } from '../../../../gitHistory/types/messages';
import { handler as baseHandler, type WebviewHandler } from '../../../util/vscode';
import type { Writable } from '../types';

export const handler = baseHandler as WebviewHandler<Writable<GitHistoryWebviewEvents>, GitHistoryExtensionEvents>;
