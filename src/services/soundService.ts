import { Audio } from 'expo-av';

export type ChessSoundType = 'move' | 'capture' | 'check' | 'castle' | 'brilliant' | 'blunder';

const SOUND_ASSETS: Record<ChessSoundType, any> = {
  move: require('../../assets/sounds/move.wav'),
  capture: require('../../assets/sounds/capture.wav'),
  check: require('../../assets/sounds/check.wav'),
  castle: require('../../assets/sounds/castle.wav'),
  brilliant: require('../../assets/sounds/brilliant.wav'),
  blunder: require('../../assets/sounds/blunder.wav'),
};

class SoundService {
  private enabled = true;
  private cache: Partial<Record<ChessSoundType, Audio.Sound>> = {};

  setEnabled(val: boolean) {
    this.enabled = val;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  async play(type: ChessSoundType) {
    if (!this.enabled) return;
    try {
      let sound = this.cache[type];
      if (!sound) {
        const loaded = await Audio.Sound.createAsync(SOUND_ASSETS[type], {
          shouldPlay: false,
          volume: 0.85,
        });
        sound = loaded.sound;
        this.cache[type] = sound;
      }
      await sound.setPositionAsync(0);
      await sound.playAsync();
    } catch {
      // Ignore audio errors on muted/backgrounded devices
    }
  }

  playForSan(san?: string, label?: string | null) {
    if (!this.enabled) return;
    if (label === 'Brilliant') {
      this.play('brilliant');
      return;
    }
    if (label === 'Blunder') {
      this.play('blunder');
      return;
    }
    if (!san) {
      this.play('move');
      return;
    }
    if (san.includes('+') || san.includes('#')) {
      this.play('check');
    } else if (san.startsWith('O-O')) {
      this.play('castle');
    } else if (san.includes('x')) {
      this.play('capture');
    } else {
      this.play('move');
    }
  }
}

export const soundService = new SoundService();
