import { renderTrack, type Track } from './synth'
onmessage = (e: MessageEvent<Track>) => { const [l, r] = renderTrack(e.data); (postMessage as (m: unknown, t: Transferable[]) => void)([l, r], [l.buffer, r.buffer]) }
