// Runs on the audio thread: turns the microphone's sound into 50 ms pieces of 16-bit mono at 16 kHz
// (what the speech service takes) with their loudness. Used by listen.js.
const RATE = 16000, SIZE = 800;
class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / RATE; // microphone samples per output sample
    this.sum = 0; this.filled = 0; // the output sample being averaged
    this.pcm = new Int16Array(SIZE); this.at = 0; this.power = 0;
  }
  process([input]) {
    const ch = input[0];
    if (!ch) return true;
    for (const x of ch) {
      for (let left = 1; left > 1e-9;) {
        const take = Math.min(left, this.step - this.filled);
        this.sum += x * take; this.filled += take; left -= take;
        if (this.filled < this.step - 1e-9) continue;
        const v = Math.max(-1, Math.min(1, this.sum / this.step));
        this.sum = 0; this.filled = 0;
        this.pcm[this.at++] = v < 0 ? v * 32768 : v * 32767;
        this.power += v * v;
        if (this.at < SIZE) continue;
        this.port.postMessage({ pcm: this.pcm, level: Math.sqrt(this.power / SIZE) }, [this.pcm.buffer]);
        this.pcm = new Int16Array(SIZE); this.at = 0; this.power = 0;
      }
    }
    return true;
  }
}
registerProcessor("lt-mic", Mic);
