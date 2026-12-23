import { describe, expect, it, vi } from 'vitest';
import { ScreenMirrorSession, screenMirrorError } from './screen-mirror';

function display() {
  const track = Object.assign(new EventTarget(), { stop: vi.fn(), readyState: 'live' });
  const audio = { stop: vi.fn() };
  const stream = { getTracks: () => [track, audio], getVideoTracks: () => [track] } as unknown as MediaStream;
  return { track, audio, stream };
}

describe('local screen sharing lifecycle', () => {
  it('captures only after an explicit start', async () => {
    const onStream = vi.fn();
    const capture = vi.fn().mockResolvedValue(display().stream);
    const session = new ScreenMirrorSession(onStream);
    expect(capture).not.toHaveBeenCalled();
    await session.start(capture);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(onStream).toHaveBeenLastCalledWith(await capture.mock.results[0].value);
  });
  it('stops all tracks and clears the preview when closed, logged out or navigated away', async () => {
    const { track, audio, stream } = display();
    const changed = vi.fn();
    const session = new ScreenMirrorSession(changed);
    await session.start(async () => stream);
    session.stop();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(audio.stop).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenLastCalledWith(null);
  });
  it('does not restore a capture authorized after the panel was closed', async () => {
    const { track, stream } = display();
    const changed = vi.fn();
    const session = new ScreenMirrorSession(changed);
    let authorize!: (stream: MediaStream) => void;
    const pending = session.start(() => new Promise(resolve => { authorize = resolve; }));
    session.stop();
    authorize(stream);
    await pending;
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(changed).not.toHaveBeenCalledWith(stream);
  });
  it('clears capture when the browser stops sharing', async () => {
    const { track, stream } = display();
    const changed = vi.fn();
    const session = new ScreenMirrorSession(changed);
    await session.start(async () => stream);
    track.dispatchEvent(new Event('ended'));
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenLastCalledWith(null);
  });
  it('does not announce cancelled permission as connected', async () => {
    const changed = vi.fn();
    const session = new ScreenMirrorSession(changed);
    const denied = Object.assign(new Error('private detail'), { name: 'NotAllowedError' });
    await expect(session.start(async () => { throw denied; })).rejects.toThrow();
    expect(changed).toHaveBeenLastCalledWith(null);
    expect(screenMirrorError(denied)).toContain('Nada foi capturado');
    expect(screenMirrorError(denied)).not.toContain('private detail');
  });
  it('rejects an empty or already-ended capture', async () => {
    const { stream, track } = display();
    track.readyState = 'ended';
    const changed = vi.fn();
    const session = new ScreenMirrorSession(changed);
    await expect(session.start(async () => stream)).rejects.toThrow('No live display track');
    expect(track.stop).toHaveBeenCalledOnce();
    expect(changed).not.toHaveBeenCalledWith(stream);
  });
});