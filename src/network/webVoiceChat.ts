/**
 * Browser WebSocket live voice chat engine (16 kHz mono Int16 PCM chunks)
 * with independent Mic ON/OFF and Speaker ON/OFF controls.
 */
export class WebVoiceChat {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private micEnabled = false;
  private speakerEnabled = true;
  private nextPlayAt = 0;
  private speakerGain: GainNode | null = null;
  private onSendPacket: (base64Pcm: string) => void;

  constructor(onSendPacket: (base64Pcm: string) => void) {
    this.onSendPacket = onSendPacket;
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-16, this.ctx.currentTime);
      comp.knee.setValueAtTime(12, this.ctx.currentTime);
      comp.ratio.setValueAtTime(6, this.ctx.currentTime);
      comp.attack.setValueAtTime(0.003, this.ctx.currentTime);
      comp.release.setValueAtTime(0.15, this.ctx.currentTime);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(this.speakerEnabled ? 1.85 : 0, this.ctx.currentTime);
      gain.connect(comp);
      comp.connect(this.ctx.destination);
      this.speakerGain = gain;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  async setMicEnabled(enabled: boolean): Promise<{ ok: boolean; message?: string }> {
    if (!enabled) {
      this.stopMic();
      return { ok: true };
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      return {
        ok: false,
        message: 'Microphone is not supported in this browser.',
      };
    }

    try {
      const ctx = this.ensureAudioContext();
      if (!ctx) return { ok: false, message: 'AudioContext unavailable.' };

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.stream = stream;
      this.micEnabled = true;

      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      const muteOut = ctx.createGain();
      muteOut.gain.value = 0;

      const inputRate = ctx.sampleRate;
      const targetRate = 16000;
      const step = inputRate / targetRate;

      proc.onaudioprocess = (ev) => {
        if (!this.micEnabled) return;
        const input = ev.inputBuffer.getChannelData(0);
        const outLen = Math.floor(input.length / step);
        if (outLen <= 0) return;

        let peak = 0;
        const int16 = new Int16Array(outLen);
        for (let i = 0; i < outLen; i++) {
          const sample = Math.max(-1, Math.min(1, input[Math.floor(i * step)] || 0));
          const abs = Math.abs(sample);
          if (abs > peak) peak = abs;
          int16[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        }
        if (peak < 0.012) return; // voice gate

        const bytes = new Uint8Array(int16.buffer);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) {
          bin += String.fromCharCode(bytes[i]);
        }
        this.onSendPacket(btoa(bin));
      };

      src.connect(proc);
      proc.connect(muteOut);
      muteOut.connect(ctx.destination);

      this.sourceNode = src;
      this.processorNode = proc;
      this.silentGain = muteOut;
      return { ok: true };
    } catch {
      this.stopMic();
      return {
        ok: false,
        message: 'Microphone permission denied.',
      };
    }
  }

  setSpeakerEnabled(enabled: boolean): void {
    this.speakerEnabled = enabled;
    if (this.ctx && this.speakerGain) {
      this.speakerGain.gain.setTargetAtTime(
        enabled ? 1.85 : 0,
        this.ctx.currentTime,
        0.03
      );
    }
    if (!enabled) {
      this.nextPlayAt = 0;
    }
  }

  playIncomingBase64(base64Pcm: string): void {
    if (!this.speakerEnabled || !base64Pcm) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    try {
      const bin = atob(base64Pcm);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const int16 = new Int16Array(bytes.buffer);
      if (int16.length === 0) return;

      const buf = ctx.createBuffer(1, int16.length, 16000);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < int16.length; i++) {
        ch[i] = int16[i] / 32768;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.speakerGain ?? ctx.destination);

      const now = ctx.currentTime;
      if (this.nextPlayAt < now || this.nextPlayAt > now + 0.35) {
        this.nextPlayAt = now + 0.02;
      }
      src.start(this.nextPlayAt);
      this.nextPlayAt += buf.duration;
    } catch {
      // ignore malformed audio chunk
    }
  }

  stopMic(): void {
    this.micEnabled = false;
    if (this.processorNode) {
      try {
        this.processorNode.disconnect();
      } catch {
        // ignore
      }
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    if (this.silentGain) {
      try {
        this.silentGain.disconnect();
      } catch {
        // ignore
      }
      this.silentGain = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
  }

  dispose(): void {
    this.stopMic();
    this.nextPlayAt = 0;
  }
}
