export type PlatformKind = 'youtube' | 'crazygames' | 'poki' | 'standalone';

interface YTGameSDK {
  SDK_VERSION?: string;
  IN_PLAYABLES_ENV?: boolean;
  game?: {
    firstFrameReady: () => void;
    gameReady: () => void;
    saveData: (data: string) => Promise<void>;
    loadData: () => Promise<string>;
  };
  system?: {
    isAudioEnabled: () => boolean;
    onAudioEnabledChange: (cb: (enabled: boolean) => void) => () => void;
    onPause: (cb: () => void) => () => void;
    onResume: (cb: () => void) => () => void;
  };
  engagement?: {
    sendScore: (score: { value: number }) => Promise<void>;
  };
  ads?: {
    requestInterstitialAd?: () => Promise<void>;
    requestRewardedAd?: (placementId?: string) => Promise<{ rewarded?: boolean } | boolean | void>;
  };
}

declare global {
  interface Window {
    ytgame?: YTGameSDK;
    CrazyGames?: {
      SDK?: {
        ad?: {
          requestAd: (
            type: 'midgame' | 'rewarded',
            callbacks: {
              adStarted?: () => void;
              adFinished?: () => void;
              adError?: (err: unknown) => void;
            }
          ) => void;
        };
      };
    };
    PokiSDK?: {
      init?: () => Promise<void>;
      gameLoadingFinished?: () => void;
      gameplayStart?: () => void;
      gameplayStop?: () => void;
      commercialBreak?: () => Promise<void>;
      rewardedBreak?: () => Promise<boolean>;
    };
  }
}

const STORAGE_KEY = 'orbit_crusher_save_v1';

export class PlatformAdapter {
  public readonly kind: PlatformKind;
  private hasLoadedCloud = false;
  private audioEnabled = true;
  private audioListeners = new Set<(enabled: boolean) => void>();
  private pauseListeners = new Set<() => void>();
  private resumeListeners = new Set<() => void>();

  constructor() {
    if (typeof window !== 'undefined' && window.ytgame && window.ytgame.IN_PLAYABLES_ENV) {
      this.kind = 'youtube';
    } else if (typeof window !== 'undefined' && window.CrazyGames?.SDK) {
      this.kind = 'crazygames';
    } else if (typeof window !== 'undefined' && window.PokiSDK) {
      this.kind = 'poki';
    } else {
      this.kind = 'standalone';
    }

    this.bindPlatformEvents();
  }

  private bindPlatformEvents(): void {
    if (this.kind === 'youtube' && window.ytgame?.system) {
      try {
        this.audioEnabled = window.ytgame.system.isAudioEnabled();
      } catch {
        this.audioEnabled = true;
      }
      window.ytgame.system.onAudioEnabledChange((enabled) => {
        this.audioEnabled = enabled;
        this.audioListeners.forEach((cb) => cb(enabled));
      });
      window.ytgame.system.onPause(() => {
        this.pauseListeners.forEach((cb) => cb());
      });
      window.ytgame.system.onResume(() => {
        this.resumeListeners.forEach((cb) => cb());
      });
    } else {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.pauseListeners.forEach((cb) => cb());
        } else {
          this.resumeListeners.forEach((cb) => cb());
        }
      });
    }
  }

  public notifyFirstFrameReady(): void {
    try {
      window.ytgame?.game?.firstFrameReady();
    } catch {
      // ignore outside YouTube
    }
  }

  public notifyGameReady(): void {
    try {
      window.ytgame?.game?.gameReady();
      window.PokiSDK?.gameLoadingFinished?.();
    } catch {
      // ignore
    }
  }

  public notifyGameplayStart(): void {
    try {
      window.PokiSDK?.gameplayStart?.();
    } catch {
      // ignore
    }
  }

  public notifyGameplayStop(): void {
    try {
      window.PokiSDK?.gameplayStop?.();
    } catch {
      // ignore
    }
  }

  public isAudioEnabled(): boolean {
    return this.audioEnabled;
  }

  public setLocalAudioEnabled(enabled: boolean): void {
    this.audioEnabled = enabled;
    this.audioListeners.forEach((cb) => cb(enabled));
  }

  public onAudioChange(cb: (enabled: boolean) => void): () => void {
    this.audioListeners.add(cb);
    return () => this.audioListeners.delete(cb);
  }

  public onPause(cb: () => void): () => void {
    this.pauseListeners.add(cb);
    return () => this.pauseListeners.delete(cb);
  }

  public onResume(cb: () => void): () => void {
    this.resumeListeners.add(cb);
    return () => this.resumeListeners.delete(cb);
  }

  public async loadData(): Promise<string | null> {
    if (this.kind === 'youtube' && window.ytgame?.game) {
      try {
        const raw = await window.ytgame.game.loadData();
        this.hasLoadedCloud = true;
        return raw && raw.length > 0 ? raw : null;
      } catch {
        this.hasLoadedCloud = true;
        return null;
      }
    }

    this.hasLoadedCloud = true;
    try {
      return window.localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  public async saveData(serialized: string): Promise<void> {
    // YouTube certification rule: never call saveData before loadData finishes
    if (!this.hasLoadedCloud) return;

    if (this.kind === 'youtube' && window.ytgame?.game) {
      try {
        await window.ytgame.game.saveData(serialized);
      } catch {
        // swallow transient cloud errors
      }
      return;
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // ignore storage quota errors
    }
  }

  public async sendScore(value: number): Promise<void> {
    if (this.kind === 'youtube' && window.ytgame?.engagement) {
      try {
        await window.ytgame.engagement.sendScore({ value: Math.floor(value) });
      } catch {
        // ignore
      }
    }
  }

  public async requestRewardedAd(placementId = 'double_run_shards'): Promise<boolean> {
    this.pauseListeners.forEach((cb) => cb());
    try {
      if (this.kind === 'youtube' && window.ytgame?.ads?.requestRewardedAd) {
        const res = await window.ytgame.ads.requestRewardedAd(placementId);
        if (typeof res === 'boolean') return res;
        if (res && typeof res === 'object' && 'rewarded' in res) {
          return Boolean(res.rewarded);
        }
        return true;
      }

      if (this.kind === 'crazygames' && window.CrazyGames?.SDK?.ad) {
        return await new Promise<boolean>((resolve) => {
          window.CrazyGames!.SDK!.ad!.requestAd('rewarded', {
            adFinished: () => resolve(true),
            adError: () => resolve(false),
          });
        });
      }

      if (this.kind === 'poki' && window.PokiSDK?.rewardedBreak) {
        return await window.PokiSDK.rewardedBreak();
      }

      // Standalone web demo: simulate brief rewarded boost smoothly
      await new Promise((r) => setTimeout(r, 450));
      return true;
    } catch {
      return false;
    } finally {
      this.resumeListeners.forEach((cb) => cb());
    }
  }

  public async requestInterstitialAd(): Promise<void> {
    this.pauseListeners.forEach((cb) => cb());
    try {
      if (this.kind === 'youtube' && window.ytgame?.ads?.requestInterstitialAd) {
        await window.ytgame.ads.requestInterstitialAd();
      } else if (this.kind === 'crazygames' && window.CrazyGames?.SDK?.ad) {
        await new Promise<void>((resolve) => {
          window.CrazyGames!.SDK!.ad!.requestAd('midgame', {
            adFinished: () => resolve(),
            adError: () => resolve(),
          });
        });
      } else if (this.kind === 'poki' && window.PokiSDK?.commercialBreak) {
        await window.PokiSDK.commercialBreak();
      }
    } catch {
      // ignore ad fill failures
    } finally {
      this.resumeListeners.forEach((cb) => cb());
    }
  }
}
