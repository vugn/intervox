export function base64ToFloat32Array(base64: string): Float32Array {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const int16Array = new Int16Array(bytes.buffer);
  const float32Array = new Float32Array(int16Array.length);
  for (let i = 0; i < int16Array.length; i++) {
    float32Array[i] = int16Array[i] / 32768.0;
  }
  return float32Array;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function float32ArrayToBase64(float32Array: Float32Array): string {
  const int16Array = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32Array[i]));
    int16Array[i] = clamped < 0 ? clamped * 32768 : clamped * 32767;
  }
  return arrayBufferToBase64(int16Array.buffer);
}

export function downsampleFloat32ToInt16(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number = 16000,
): Int16Array {
  if (Math.abs(inputSampleRate - targetSampleRate) < 10) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 32768 : s * 32767;
    }
    return out;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const frac = srcIdx - i0;
    const sample = Math.max(
      -1,
      Math.min(1, input[i0] + (input[i1] - input[i0]) * frac),
    );
    out[i] = sample < 0 ? sample * 32768 : sample * 32767;
  }
  return out;
}

export const PCM_CAPTURE_WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._chunkSize = 1600;
    this._out = new Int16Array(this._chunkSize);
    this._outIdx = 0;
    this._srcPos = 0;
    this._prevSample = 0;
    this._hasPrev = false;
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input || input.length === 0) return true;

    const step = sampleRate / 16000;
    if (Math.abs(step - 1) < 0.001) {
      for (let i = 0; i < input.length; i++) {
        const s = Math.max(-1, Math.min(1, input[i]));
        this._out[this._outIdx++] = s < 0 ? s * 32768 : s * 32767;
        if (this._outIdx === this._chunkSize) this._flush();
      }
      return true;
    }

    let pos = this._srcPos;
    while (pos < input.length) {
      const i0 = Math.floor(pos);
      const frac = pos - i0;
      const s0 = i0 < 0 ? (this._hasPrev ? this._prevSample : input[0]) : input[i0];
      const i1 = i0 + 1;
      if (i1 >= input.length) break;
      const s1 = i1 < 0 ? (this._hasPrev ? this._prevSample : input[0]) : input[i1];
      const val = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
      this._out[this._outIdx++] = val < 0 ? val * 32768 : val * 32767;
      if (this._outIdx === this._chunkSize) this._flush();
      pos += step;
    }

    this._srcPos = pos - input.length;
    this._prevSample = input[input.length - 1];
    this._hasPrev = true;
    return true;
  }

  _flush() {
    let sumSq = 0;
    for (let i = 0; i < this._chunkSize; i++) {
      const norm = this._out[i] / 32768;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / this._chunkSize);
    const level = Math.min(100, rms * 350);
    const buf = this._out.buffer;
    this.port.postMessage({ pcm: buf, level }, [buf]);
    this._out = new Int16Array(this._chunkSize);
    this._outIdx = 0;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`;

export class AudioQueue {
  private audioContext: AudioContext;
  private inputSampleRate: number;
  private outputNode: GainNode;
  private streamDestination: MediaStreamAudioDestinationNode | null = null;
  private audioElement: HTMLAudioElement | null = null;
  private nextStartTime: number;
  private sources: AudioBufferSourceNode[] = [];
  private playing = false;
  private closed = false;
  private onPlaybackStateChange?: (playing: boolean) => void;

  constructor(
    sampleRate: number = 24000,
    outputDeviceId?: string,
    onPlaybackStateChange?: (playing: boolean) => void,
  ) {
    this.inputSampleRate = sampleRate;
    this.onPlaybackStateChange = onPlaybackStateChange;
    this.audioContext = new (
      window.AudioContext || (window as any).webkitAudioContext
    )({ sampleRate });
    this.outputNode = this.audioContext.createGain();
    this.outputNode.connect(this.audioContext.destination);
    this.nextStartTime = this.audioContext.currentTime;

    if (outputDeviceId) {
      void this.setOutputDevice(outputDeviceId);
    }
  }

  async setOutputDevice(outputDeviceId: string) {
    if (!outputDeviceId || this.closed) return;

    const ctxAny = this.audioContext as any;
    if (typeof ctxAny.setSinkId === "function") {
      try {
        await ctxAny.setSinkId(outputDeviceId);
        return;
      } catch (error) {
        console.error("AudioContext setSinkId failed, trying HTMLAudioElement fallback:", error);
      }
    }

    if (!this.streamDestination || !this.audioElement) {
      this.streamDestination = this.audioContext.createMediaStreamDestination();
      this.outputNode.disconnect();
      this.outputNode.connect(this.streamDestination);
      this.audioElement = new Audio();
      this.audioElement.autoplay = true;
      this.audioElement.srcObject = this.streamDestination.stream;
    }

    const elementAny = this.audioElement as any;
    if (typeof elementAny.setSinkId === "function") {
      try {
        await elementAny.setSinkId(outputDeviceId);
      } catch (error) {
        console.error("Failed to set output device:", error);
      }
    }
  }

  async unlock(): Promise<void> {
    if (this.closed) return;
    try {
      if (this.audioContext.state === "suspended") {
        await this.audioContext.resume();
      }
      const buffer = this.audioContext.createBuffer(1, 1, this.inputSampleRate);
      const source = this.audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(this.outputNode);
      source.start(0);
    } catch {
      // ignore unlock errors when no gesture is present
    }
  }

  isPlaying(): boolean {
    return this.playing;
  }

  getRemainingPlaybackMs(): number {
    return Math.max(0, (this.nextStartTime - this.audioContext.currentTime) * 1000);
  }

  private updatePlaying(next: boolean) {
    if (this.playing === next) return;
    this.playing = next;
    this.onPlaybackStateChange?.(next);
  }

  playChunk(float32Array: Float32Array) {
    if (this.closed || float32Array.length === 0) return;

    if (this.audioContext.state === "suspended") {
      void this.audioContext.resume();
    }

    const buffer = this.audioContext.createBuffer(
      1,
      float32Array.length,
      this.inputSampleRate,
    );
    buffer.getChannelData(0).set(float32Array);

    const source = this.audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputNode);

    const currentTime = this.audioContext.currentTime;
    const startTime = Math.max(currentTime + 0.02, this.nextStartTime);
    this.nextStartTime = startTime + buffer.duration;

    this.sources.push(source);
    this.updatePlaying(true);

    source.onended = () => {
      this.sources = this.sources.filter((s) => s !== source);
      if (this.sources.length === 0) {
        this.updatePlaying(false);
      }
    };

    source.start(startTime);
  }

  stopAll() {
    const activeSources = [...this.sources];
    this.sources = [];
    for (const source of activeSources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // ignore already stopped sources
      }
    }
    this.nextStartTime = this.audioContext.currentTime;
    this.updatePlaying(false);
  }

  close() {
    this.closed = true;
    this.stopAll();
    if (this.audioElement) {
      this.audioElement.pause();
      this.audioElement.srcObject = null;
      this.audioElement = null;
    }
    this.streamDestination = null;
    if (this.audioContext.state !== "closed") {
      void this.audioContext.close().catch(() => undefined);
    }
  }
}
