import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { IpcChannel, IpcContract } from '../../shared/ipc';

/** Same number of arguments, but nothing is known about them: they come from another process. */
type Unchecked<Args extends unknown[]> = { [Index in keyof Args]: unknown };

type Handler<Channel extends IpcChannel> = (
  event: IpcMainInvokeEvent,
  ...args: Unchecked<IpcContract[Channel]['args']>
) => IpcContract[Channel]['result'] | Promise<IpcContract[Channel]['result']>;

/** One handler per channel of the contract. A missing channel is a compile error. */
export type RequestHandlers = { [Channel in IpcChannel]: Handler<Channel> };

export function handleRequests(handlers: RequestHandlers): void {
  for (const [channel, handler] of Object.entries(handlers)) ipcMain.handle(channel, handler);
}
