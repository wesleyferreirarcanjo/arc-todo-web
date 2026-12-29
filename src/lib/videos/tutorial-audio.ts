import { painter, timeline, type Scene } from './tutorial-scenes';

export function audible(samples: Float32Array) {
  let energy = 0;
  for (const value of samples) energy += value * value;
  return samples.length > 0 && energy / samples.length > 0.000001;
}

export interface Lesson {
  scenes: Scene[];
  brand: string;
  locale: string;
}

async function openClip(blob: Blob, startMs: number, signal: AbortSignal) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const url = URL.createObjectURL(blob);
  let timer: number | undefined;
  try {
    signal.throwIfAborted();
    await new Promise<void>((resolve,reject) => {
      timer = window.setTimeout(() => reject(Error('Clip unavailable')),15000);
      video.onerror = () => reject(Error('Clip unavailable'));
      video.onloadeddata = () => {
        if (startMs === 0) resolve();
        else {
          video.onseeked = () => resolve();
          video.currentTime = startMs/1000;
        }
      };
      video.src = url;
    });
    signal.throwIfAborted();
    return video;
  } finally {
    window.clearTimeout(timer);
    URL.revokeObjectURL(url);
  }
}

export async function poster(canvas: HTMLCanvasElement, scene: Scene, brand: string, blob: Blob, signal: AbortSignal) {
  const visual = scene.nodes ? await createImageBitmap(blob) : await openClip(blob,scene.startMs,signal);
  try {
    signal.throwIfAborted();
    painter(canvas,scene,visual,brand,scene.endMs-scene.startMs,true)(0,true);
  } finally {
    if (visual instanceof HTMLVideoElement) visual.removeAttribute('src');
    else visual.close();
  }
}

export async function playLesson(lesson: Lesson, canvas: HTMLCanvasElement, read: (ref: string) => Promise<Blob>,
                                 signal: AbortSignal, mimeType?: string) {
  const audio = new AudioContext();
  const videos: HTMLVideoElement[] = [];
  const images: ImageBitmap[] = [];
  let recorder: MediaRecorder | undefined;
  let stream: MediaStream | undefined;
  const chunks: Blob[] = [];
  const {scenes,brand,locale} = lesson;
  const reduced = !mimeType && matchMedia('(prefers-reduced-motion: reduce)').matches;
  canvas.width = 1280;
  canvas.height = 720;
  canvas.lang = locale;
  try {
    if (audio.state !== 'running') {
      await Promise.race([audio.resume(),new Promise((_,reject) => setTimeout(() => reject(Error('Audio unavailable')),2000))]);
    }
    const assets = [];
    for (const scene of scenes) {
      signal.throwIfAborted();
      const speech = scene.audioRef ? await audio.decodeAudioData(await (await read(scene.audioRef)).arrayBuffer()) : null;
      if ((mimeType && !speech) || (speech && (speech.duration > 30 || !audible(speech.getChannelData(0))))) {
        throw Error('Check narration');
      }
      const blob = await read(scene.visualRef);
      let visual: HTMLVideoElement | ImageBitmap;
      if (scene.nodes) {
        visual = await createImageBitmap(blob);
        images.push(visual);
      } else {
        const video = await openClip(blob,scene.startMs,signal);
        videos.push(video);
        if (video.duration*1000 + 150 < scene.endMs) throw Error('Clip shorter than selected interval');
        visual = video;
      }
      assets.push({speech,visual});
    }
    const speechMs = assets.map(({speech}) => Math.round((speech?.duration ?? 0)*1000));
    const cues = timeline(scenes,speechMs);
    const draw = assets.map(({visual},i) => painter(canvas,scenes[i],visual,brand,cues[i].end-cues[i].start,reduced));
    const destination = audio.createMediaStreamDestination();
    const total = cues[cues.length-1].end;
    let stopped: Promise<void> | undefined;
    signal.throwIfAborted();
    draw[0](0,true);
    if (mimeType) {
      // Recorders skip time without audio input, so an inaudible constant signal keeps pauses in the file.
      const floor = audio.createConstantSource();
      floor.offset.value = 0.00001;
      floor.connect(destination);
      floor.start();
      stream = canvas.captureStream(30);
      stream.addTrack(destination.stream.getAudioTracks()[0]);
      recorder = new MediaRecorder(stream,{mimeType,videoBitsPerSecond:1500000});
      recorder.ondataavailable = e => chunks.push(e.data);
      stopped = new Promise<void>((resolve,reject) => {
        recorder!.onstop = () => resolve();
        recorder!.onerror = () => reject(Error('Recording failed'));
      });
      recorder.start();
    }
    const start = audio.currentTime;
    for (const [i,{speech,visual}] of assets.entries()) {
      if (speech) {
        const source = audio.createBufferSource();
        source.buffer = speech;
        source.connect(mimeType ? destination : audio.destination);
        source.start(start + cues[i].start/1000);
      }
      const video = visual instanceof HTMLVideoElement ? visual : null;
      if (video) await video.play();
      do {
        signal.throwIfAborted();
        if (document.hidden || audio.state !== 'running') throw Error('Keep the project tab visible');
        const elapsed = (audio.currentTime-start)*1000 - cues[i].start;
        if (video && (elapsed >= scenes[i].endMs-scenes[i].startMs || video.currentTime*1000 >= scenes[i].endMs)) video.pause();
        draw[i](elapsed,elapsed < speechMs[i] || !speech);
        await new Promise<void>(resolve => window.setTimeout(resolve, 1000/30));
      } while ((audio.currentTime-start)*1000 < cues[i].end);
      video?.pause();
    }
    if (!recorder || !mimeType) return;
    recorder.stop();
    await stopped;
    const blob = new Blob(chunks,{type:mimeType.split(';')[0]});
    const check = await openClip(blob,0,signal);
    videos.push(check);
    if (check.videoWidth !== canvas.width || check.videoHeight !== canvas.height) throw Error('Missing video track');
    const decoded = await audio.decodeAudioData(await blob.arrayBuffer());
    const durationMs = Math.round(decoded.duration*1000);
    const samples = decoded.getChannelData(0);
    if (Math.abs(durationMs-total) > 350 || !cues.every(c => audible(samples.subarray(
      c.start*decoded.sampleRate/1000,c.captionEnd*decoded.sampleRate/1000)))) throw Error('Check exported speech');
    return {blob,manifest:{durationMs,speechMs,audible:true,captions:cues.length}};
  } finally {
    if (recorder?.state === 'recording') recorder.stop();
    stream?.getTracks().forEach(track => track.stop());
    videos.forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); });
    images.forEach(image => image.close());
    await audio.close();
  }
}
