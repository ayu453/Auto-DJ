import { storage, makeId } from './Storage.js';
import { analyzeFile } from '../audio/BeatAnalyzer.js';
const titleFrom = name => name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
export class MusicLibrary {
  constructor() { this.tracks = []; }
  async load() {
    this.tracks = await storage.getAllTracks();
    // Rebuild local analysis metadata whenever the beat-grid algorithm changes.
    for (const track of this.tracks) {
      if ((track.analysisVersion || 0) < 7 && track.blob) {
        try {
          const info = await analyzeFile(track.blob);
          Object.assign(track, {
            duration: info.duration, bpm: info.bpm, beatOffset: info.beatOffset,
            beatGridOffset: info.beatGridOffset, barLength: info.barLength,
            beatConfidence: info.beatConfidence, beatInterval: info.beatInterval,
            phraseLength: info.phraseLength, phraseBars: info.phraseBars,
            key: info.key, keyConfidence: info.keyConfidence,
            structure: info.structure, analysisVersion: info.analysisVersion
          });
          await storage.putTrack(track);
        } catch (error) { console.warn('Track analysis upgrade skipped:', track.name, error); }
      }
    }
    this.tracks.sort((a,b) => a.addedAt - b.addedAt);
    return this.tracks;
  }
  async addFiles(files, onProgress) {
    const added = [];
    for (const file of files) {
      if (!file.type.startsWith('audio/') && !/\.(mp3|wav|flac|m4a|aac|ogg|opus|aiff?)$/i.test(file.name)) continue;
      try {
        const info = await analyzeFile(file);
        const track = {
          id: makeId(), name: titleFrom(file.name), fileName: file.name, artist: '',
          blob: file, duration: info.duration, bpm: info.bpm,
          beatOffset: info.beatOffset, beatGridOffset: info.beatGridOffset,
          barLength: info.barLength, beatConfidence: info.beatConfidence,
          beatInterval: info.beatInterval, phraseLength: info.phraseLength, phraseBars: info.phraseBars,
          key: info.key, keyConfidence: info.keyConfidence,
          structure: info.structure, analysisVersion: info.analysisVersion, addedAt: Date.now()
        };
        await storage.putTrack(track); this.tracks.push(track); added.push(track);
        onProgress?.({ file, track });
      } catch (error) { onProgress?.({ file, error }); }
    }
    return added;
  }
  async remove(id) {
    await storage.deleteTrack(id);
    this.tracks = this.tracks.filter(track => track.id !== id);
  }
  search(query = '') {
    const q = query.toLowerCase();
    return this.tracks.filter(t => (t.name + ' ' + (t.artist || '')).toLowerCase().includes(q));
  }
}
