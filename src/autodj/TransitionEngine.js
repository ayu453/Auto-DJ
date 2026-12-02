export class TransitionEngine {
  constructor(mixer, decks, onComplete) {
    this.mixer = mixer; this.decks = decks; this.onComplete = onComplete;
    this.timer = null; this.running = false; this.token = 0; this.vocalProtection = true; this.step = null;
  }

  alignedCue(track, requestedCue = 0) {
    const bpm = Number(track?.bpm) || 0;
    const beat = bpm ? 60 / bpm : Number(track?.beatInterval) || 0;
    const offset = Math.max(0, Number(track?.beatOffset) || 0);
    const intro = Math.max(0, Number(track?.structure?.introEnd) || 0);
    const requested = Math.max(requestedCue, intro);
    if (!beat) return requested;
    const bar = beat * 4;
    return offset + Math.max(0, Math.ceil((requested - offset) / bar)) * bar;
  }

  async transition(fromId, toId, seconds = 8, plan = { style: 'bass-swap' }) {
    if (this.running) return false;
    const from = this.decks[fromId], to = this.decks[toId];
    if (!from?.track || !to?.track || !from.playing) return false;
    this.running = true;
    const token = ++this.token;
    let loopStarted = false;
    try {
      await this.mixer.resume();
      const outgoingBpm = Number(from.track.bpm) || 0;
      const incomingBpm = Number(to.track.bpm) || 0;
      const rate = outgoingBpm && incomingBpm ? outgoingBpm / incomingBpm : 1;
      const matched = rate >= .94 && rate <= 1.06;
      to.setRate(matched ? rate : 1);

      const cue = this.alignedCue(to.track, Number(plan.incomingCue) || 0);
      to.setCurrentTime(cue);
      this.mixer.setDeckSide(fromId, .001);
      await to.play();
      if (!this.running || token !== this.token) { to.pause(); return false; }

      const bars = Math.max(4, Math.min(16, Number(plan.bars) || 8));
      const duration = Math.max(5, Math.min(18,
        outgoingBpm ? (60 / outgoingBpm) * 4 * bars : seconds)) * 1000;
      // Schedule the actual deck gains on the audio clock. UI timers may be throttled
      // when the tab is backgrounded, but the crossfade curve continues in Web Audio.
      this.mixer.scheduleCrossfade?.(fromId, toId, duration / 1000, 1);
      // Use the Web Audio clock: unlike performance.now()/rAF, it pauses with a suspended audio context.
      // This prevents a delayed background-tab frame from fast-forwarding the mix.
      const start = this.mixer.engine.context.currentTime;
      const startValue = fromId === 'A' ? 0 : 1;
      const endValue = toId === 'A' ? 0 : 1;
      const fxA = from.effects, fxB = to.effects;
      const filter = !!plan.filterSweep;
      this.vocalProtection = plan.vocalProtection !== false;
      const echo = Math.max(0, Math.min(.4, Number(plan.echo) || 0));
      const beatSeconds = outgoingBpm ? 60 / outgoingBpm : Number(from.track.beatInterval) || .5;
      const loopBeats = Math.max(.25, Math.min(4, Number(plan.loopBeats) || 4));
      const loopBars = Math.max(1, Math.min(2, Number(plan.loopBars) || 2));
      const loopLength = beatSeconds * loopBeats;
      const barSeconds = beatSeconds * 4;
      const offset = Number(from.track.beatOffset) || 0;
      const elapsedBeats = Math.max(0, (from.currentTime - offset) / beatSeconds);
      const alignedBeat = Math.max(0, Math.floor(elapsedBeats));
      const loopStart = offset + Math.max(0, alignedBeat - loopBeats) * beatSeconds;

      // A short, quantized remix layer plays over the original track, then exits cleanly.
      loopStarted = plan.loopRepeat !== false &&
        from.startLoop(loopStart, loopLength, 1, plan.remix === 'beat-roll' ? .82 : .7);
      const remixDuration = Math.min(duration, beatSeconds * 4 * loopBars * 1000);
      let remixEnded = !loopStarted;
      if (loopStarted) {
        from.setMediaLevel(.52, .035);
        // Schedule remix exit on the audio clock so a backgrounded tab cannot
        // leave the loop running or the outgoing deck ducked until JS wakes up.
        const remixEndAt = start + remixDuration / 1000;
        from.stopLoop(.035, remixEndAt);
        from.setMediaLevel(1, .035, remixEndAt);
        remixEnded = true;
      }

      fxA.setEcho(echo); fxB.setEcho(0);
      fxA.setTransitionFilter(20); fxB.setTransitionFilter(filter ? 18000 : 20);

      let vocalClashes = 0;
      const step = () => {
        if (!this.running || token !== this.token) return;
        const elapsedMs = Math.max(0, this.mixer.engine.context.currentTime - start) * 1000;
        const p = Math.min(1, elapsedMs / duration);
        const outgoingVoice = from.stemMixer?.hasVocals && from.stemMixer.isVocalActive(from.currentTime);
        const incomingVoice = to.stemMixer?.hasVocals && to.stemMixer.isVocalActive(to.currentTime);
        const clash = this.vocalProtection && outgoingVoice && incomingVoice;
        if (clash) { vocalClashes++; to.stemMixer.setAutoDuck(.12); } else to.stemMixer?.setAutoDuck(1);
        // Crossfader gain automation is scheduled above; keep this timer for
        // non-automatable transition duties (FX, vocal ducking, loop cleanup).

        if (plan.bassSwap) {
          if (p < .5) {
            from.setEQ(0, -12 * p);
            to.setEQ(0, -6 * (1 - p * 2));
          } else {
            from.setEQ(0, -6 - 12 * ((p - .5) * 2));
            to.setEQ(0, -6 + 6 * ((p - .5) * 2));
          }
        }
        if (filter) {
          const rise = plan.remix === 'build-up' ? Math.min(1, p * 1.7) : p;
          fxA.setTransitionFilter(20 + 17980 * rise);
          fxB.setTransitionFilter(18000 - 17980 * p);
        }
        if (echo) fxA.setEcho(echo * (1 - p));

        if (p < 1) this.timer = setTimeout(step, 25);
        else {
          if (loopStarted && !remixEnded) from.stopLoop(.025);
          from.setMediaLevel(1, .02);
          from.stemMixer?.setAutoDuck(1); to.stemMixer?.setAutoDuck(1);
          from.stop(); from.setEQ(0, 0); to.setEQ(0, 0); from.setRate(1);
          fxA.setEcho(0); fxB.setEcho(0);
          fxA.setTransitionFilter(20); fxB.setTransitionFilter(20);
          this.running = false;
          this.onComplete?.(fromId, toId, {
            matched, style: plan.style, plan, cue,
            remix: plan.remix || 'none', loopStarted, vocalProtection: this.vocalProtection, vocalClashes, mashupMode: plan.mashupMode || 'safe-crossfade'
          });
        }
      };
      this.step = step;
      this.timer = setTimeout(step, 25);
      return true;
    } catch (error) {
      this.running = false;
      this.mixer.cancelCrossfade?.();
      this.mixer.setDeckSide(fromId, .01);
      if (loopStarted) from.stopLoop(.01);
      from.setMediaLevel(1, .01); from.stemMixer?.setAutoDuck(1); to.stemMixer?.setAutoDuck(1);
      to.pause(); to.setRate(1);
      throw error;
    }
  }

  resume() {
    if (!this.running || !this.step) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.step();
  }

  cancel() {
    this.running = false; this.token++;
    if (this.timer) clearTimeout(this.timer);
    this.mixer.cancelCrossfade?.();
    this.timer = null; this.step = null;
    for (const deck of Object.values(this.decks)) {
      deck.stopLoop(0); deck.setMediaLevel(1, .01); deck.stemMixer?.setAutoDuck(1);
      deck.setEQ(0, 0);
      deck.effects.setEcho(0);
      deck.effects.setTransitionFilter(20);
    }
  }
}
