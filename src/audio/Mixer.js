export class Mixer {
  constructor(engine, deckA, deckB) {
    this.engine = engine; this.decks = { A: deckA, B: deckB };
    this.crossfader = .5; this.master = .8;
    this.setCrossfader(.5); this.setMaster(.8);
  }
  setCrossfader(value, ramp = .025) {
    this.crossfader = Math.max(0, Math.min(1, Number(value)));
    const now = this.engine.context.currentTime;
    for (const deck of Object.values(this.decks)) {
      const param = deck.gain.gain;
      if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
      else { param.cancelScheduledValues(now); param.setValueAtTime(param.value, now); }
    }
    const a = Math.cos(this.crossfader * Math.PI / 2);
    const b = Math.sin(this.crossfader * Math.PI / 2);
    this.decks.A.setGain(a, ramp); this.decks.B.setGain(b, ramp);
  }
  scheduleCrossfade(fromId, toId, durationSeconds, blendPower = 1) {
    const context = this.engine.context;
    const now = context.currentTime;
    const from = this.decks[fromId]?.gain?.gain;
    const to = this.decks[toId]?.gain?.gain;
    if (!from || !to || !(durationSeconds > 0)) return false;
    for (const param of [from, to]) {
      if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
      else { param.cancelScheduledValues(now); param.setValueAtTime(param.value, now); }
    }
    const samples = 129;
    const a = new Float32Array(samples), b = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const p = i / (samples - 1);
      const eased = Math.min(1, p * Math.max(1, blendPower));
      const smooth = eased * eased * (3 - 2 * eased);
      a[i] = Math.cos(smooth * Math.PI / 2);
      b[i] = Math.sin(smooth * Math.PI / 2);
    }
    from.setValueCurveAtTime(a, now, durationSeconds);
    to.setValueCurveAtTime(b, now, durationSeconds);
    this.crossfader = toId === 'A' ? 0 : 1;
    return true;
  }
  cancelCrossfade() {
    const now = this.engine.context.currentTime;
    for (const deck of Object.values(this.decks)) {
      const param = deck.gain.gain;
      if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
      else { param.cancelScheduledValues(now); param.setValueAtTime(param.value, now); }
    }
  }
  setMaster(value) {
    this.master = Math.max(0, Math.min(1, Number(value)));
    this.engine.masterInput.gain.setTargetAtTime(this.master, this.engine.context.currentTime, .03);
  }
  setDeckSide(id, ramp = .02) { this.setCrossfader(id === 'A' ? 0 : 1, ramp); }
  async resume() { await this.engine.resume(); }
}
